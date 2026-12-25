import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { type Logger, silentLogger } from "../src/logger.js";
import { repoPath } from "../src/persistence/output.js";
import { rejectedIdeasPath } from "../src/persistence/rejectedIdeas.js";
import {
	readPublishedSet,
	swapPublishedSet,
} from "../src/persistence/replace.js";
import {
	type ConfirmOptions,
	confirmReplacement,
	ReplaceAllRefused,
	runReplaceAll,
} from "../src/pipeline/replaceAll.js";
import type { RunLog } from "../src/pipeline/types.js";
import {
	createFixtureProvider,
	fixtureVariant,
	SAMPLE_ARCHITECT_OUTPUT,
} from "../src/provider/fixtures.js";
import { createMockProvider, type MockResponse } from "../src/provider/mock.js";
import { ProviderRequestError } from "../src/provider/types.js";
import {
	createTempDirs,
	seedMeta,
	seedPuzzle,
	snapshot,
	type TempDirs,
	testConfig,
	testDeps,
} from "./helpers.js";

const OLD_IDS = [1, 2, 3, 4];

function git(dirs: TempDirs, ...args: string[]): string {
	return execFileSync(
		"git",
		["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
		{ cwd: dirs.root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
	);
}

let template: TempDirs;

/** Four published puzzles with metadata, one placeholder and one old run log, all committed. */
beforeAll(async () => {
	const dirs = await createTempDirs();
	for (const id of [...OLD_IDS, 901]) {
		await seedPuzzle(dirs.puzzlesDir, id, { notes: `old ${id}` });
	}
	for (const id of OLD_IDS) {
		await seedMeta(dirs.generationDir, id);
	}
	await mkdir(path.join(dirs.generationDir, "runs"));
	await writeFile(path.join(dirs.generationDir, "runs", "old.json"), "{}");
	await writeFile(path.join(dirs.root, ".gitignore"), "staging/\n");
	git(dirs, "init", "-q");
	git(dirs, "add", "-A");
	git(dirs, "commit", "-q", "-m", "old set");
	template = dirs;
});

/** A copy of the template for one test: starting git once is what keeps this file fast. */
async function publishedRepo(): Promise<TempDirs> {
	const dirs = await createTempDirs();
	await cp(template.root, dirs.root, { recursive: true });
	return dirs;
}

/** The two published folders, without the staging one. */
async function publishedFiles(dirs: TempDirs) {
	return {
		puzzles: await snapshot(dirs.puzzlesDir),
		generation: await snapshot(dirs.generationDir),
	};
}

function confirmOptions(
	overrides: Partial<ConfirmOptions> = {},
): ConfirmOptions {
	return {
		runId: "new-run",
		count: 2,
		dryRun: false,
		yes: true,
		ask: null,
		logger: silentLogger,
		...overrides,
	};
}

function architect(...script: MockResponse[]) {
	return createMockProvider({
		architect: script,
		solver: [(_, call) => ({ output: fixtureVariant(call).solver })],
		repeatLast: true,
	});
}

const accepted: MockResponse = (_, call) => ({
	output: fixtureVariant(call).candidate,
});

describe("confirmReplacement", () => {
	it("says how many puzzles go, asks, and takes no for an answer", async () => {
		const dirs = await publishedRepo();
		const messages: string[] = [];
		const logger: Logger = {
			...silentLogger,
			info: (message) => messages.push(message),
		};
		const ask = vi.fn(async () => false);
		await expect(
			confirmReplacement(
				testConfig(dirs),
				confirmOptions({ yes: false, ask, logger }),
			),
		).rejects.toThrow("Cancelled");
		expect(ask).toHaveBeenCalledWith("Replace 4 puzzles? [y/N] ");
		expect(messages[0]).toContain("4 puzzles (001-004)");

		ask.mockResolvedValueOnce(true);
		const plan = await confirmReplacement(
			testConfig(dirs),
			confirmOptions({ yes: false, ask }),
		);
		expect(plan.published.puzzleIds).toEqual(OLD_IDS);
	});

	it("refuses without a terminal unless --yes", async () => {
		const dirs = await publishedRepo();
		await expect(
			confirmReplacement(testConfig(dirs), confirmOptions({ yes: false })),
		).rejects.toThrow("--yes");
		await expect(
			confirmReplacement(testConfig(dirs), confirmOptions()),
		).resolves.toMatchObject({ runId: "new-run" });
	});

	it.each<[string, (dirs: TempDirs) => Promise<void>, string]>([
		[
			"a changed puzzle",
			(dirs) => writeFile(path.join(dirs.puzzlesDir, "002.json"), "{}"),
			"puzzles/002.json",
		],
		[
			"an untracked meta file",
			(dirs) => seedMeta(dirs.generationDir, 5),
			"generation/005.meta.json",
		],
		[
			"a deleted puzzle",
			(dirs) => rm(path.join(dirs.puzzlesDir, "004.json")),
			"puzzles/004.json",
		],
		[
			"a puzzle git ignores",
			async (dirs) => {
				await writeFile(
					path.join(dirs.root, ".git", "info", "exclude"),
					"005.json\n",
				);
				await seedPuzzle(dirs.puzzlesDir, 5);
			},
			"005.json",
		],
		[
			"a folder outside git",
			(dirs) => rm(path.join(dirs.root, ".git"), { recursive: true }),
			"not a git repository",
		],
	])(
		"refuses %s even with --yes, but only warns in a dry run",
		async (_, change, named) => {
			const dirs = await publishedRepo();
			await change(dirs);
			const refusal = confirmReplacement(testConfig(dirs), confirmOptions());
			await expect(refusal).rejects.toBeInstanceOf(ReplaceAllRefused);
			await expect(refusal).rejects.toThrow(named);

			const warn = vi.fn();
			await confirmReplacement(
				testConfig(dirs),
				confirmOptions({ dryRun: true, logger: { ...silentLogger, warn } }),
			);
			expect(warn).toHaveBeenCalledWith(expect.stringContaining(named));
		},
	);
});

describe("runReplaceAll", () => {
	async function replace(
		dirs: TempDirs,
		provider: ReturnType<typeof architect>,
		{ count = 2, dryRun = false, tiles = "text" } = {},
	) {
		const config = testConfig(dirs, (raw) => {
			raw.maxAttempts = 1;
			(raw.output as { tiles: string }).tiles = tiles;
		});
		const plan = await confirmReplacement(
			config,
			confirmOptions({ count, dryRun }),
		);
		const result = await runReplaceAll(testDeps(provider, config), plan, {
			count,
			days: { from: "2026-12-01" },
			dryRun,
		});
		return { ...result, stagingRoot: plan.stagingRoot };
	}

	it("swaps in the new batch from 001, drops the rest of the old set, keeps placeholders and run logs", async () => {
		const dirs = await publishedRepo();
		const before = await publishedFiles(dirs);
		const provider = architect(accepted);
		const result = await replace(dirs, provider);
		expect(result.replaced).toBe(true);
		expect(result.message).toContain(
			"Replaced 4 puzzles (001-004) with 2 puzzles (001-002).",
		);
		expect(result.message).toContain("commit or move any newer puzzles");

		const after = await publishedFiles(dirs);
		expect(Object.keys(after.puzzles)).toEqual([
			"001.json",
			"002.json",
			"901.json",
		]);
		expect(after.puzzles["901.json"]).toBe(before.puzzles["901.json"]);
		// The old set's days are free again: it is dated from the first one.
		expect(result.batch.lines.map(({ date }) => date)).toEqual([
			"2026-12-01",
			"2026-12-02",
		]);
		expect(after.puzzles["001.json"]).not.toBe(before.puzzles["001.json"]);
		expect(Object.keys(after.generation)).toEqual([
			"001.meta.json",
			"002.meta.json",
			"runs/new-run.json",
			"runs/old.json",
		]);
		const log = JSON.parse(
			after.generation["runs/new-run.json"] ?? "",
		) as RunLog;
		expect(log.results.map((line) => line.puzzlePath)).toEqual([
			repoPath(path.join(dirs.puzzlesDir, "001.json")),
			repoPath(path.join(dirs.puzzlesDir, "002.json")),
		]);
		expect(result.batch.runLogPath).toBe(
			path.join(dirs.generationDir, "runs", "new-run.json"),
		);
		expect(existsSync(result.stagingRoot)).toBe(false);
		// The architect is still told about the set it replaces.
		expect(provider.callsFor("architect")[0]?.messages[0]?.content).toContain(
			"Tienen teclas",
		);

		// The undo the message suggests.
		git(dirs, "restore", "puzzles", "generation");
		git(dirs, "clean", "-qf", "puzzles", "generation");
		expect(await publishedFiles(dirs)).toEqual(before);
	});

	it("leaves the kids puzzles where they are, and refuses a batch that needs their numbers", async () => {
		const dirs = await publishedRepo();
		await seedPuzzle(dirs.puzzlesDir, 3, { puzzle: { audience: "kids" } });
		git(dirs, "commit", "-aqm", "a kids puzzle");
		const before = await publishedFiles(dirs);

		const messages: string[] = [];
		const log = (message: string) => messages.push(message);
		const logger = { ...silentLogger, info: log, warn: log };
		await expect(
			confirmReplacement(testConfig(dirs), confirmOptions({ count: 3 })),
		).rejects.toThrow("the number of kids puzzle 003, which stays");
		await confirmReplacement(
			testConfig(dirs),
			confirmOptions({ count: 3, dryRun: true, logger }),
		);
		expect(messages.join()).toMatch(
			/3 puzzles \(001, 002, 004\).*The kids puzzles stay \(003\).*would refuse/,
		);

		const result = await replace(dirs, architect(accepted));
		expect(result.replaced).toBe(true);
		const after = await publishedFiles(dirs);
		expect(Object.keys(after.puzzles)).toEqual([
			"001.json",
			"002.json",
			"003.json",
			"901.json",
		]);
		expect(after.puzzles["003.json"]).toBe(before.puzzles["003.json"]);
		expect(after.generation["003.meta.json"]).toBe(
			before.generation["003.meta.json"],
		);
		expect(after.generation).not.toHaveProperty("004.meta.json");
	});

	it("swaps although an idea was turned down during the run, and the undo keeps that idea", async () => {
		const dirs = await publishedRepo();
		await writeFile(rejectedIdeasPath(dirs.generationDir), "[]\n");
		git(dirs, "add", "-A");
		git(dirs, "commit", "-q", "-m", "no rejected ideas yet");
		const before = await publishedFiles(dirs);
		const idea = { idea: "Echar la ___", reason: "No se dice en México." };
		const list = `${JSON.stringify([idea], null, "\t")}\n`;
		const result = await replace(
			dirs,
			architect((_, call) => {
				writeFileSync(rejectedIdeasPath(dirs.generationDir), list);
				return { output: fixtureVariant(call).candidate };
			}),
		);
		expect(result).toMatchObject({ replaced: true });

		// The undo the message suggests, as it is written there.
		const undo = result.message.split("from the repo root: ")[1] ?? "exit 1";
		execFileSync("sh", ["-c", undo], { cwd: dirs.root, stdio: "pipe" });
		expect(await publishedFiles(dirs)).toEqual({
			...before,
			generation: { ...before.generation, "rejected-ideas.json": list },
		});
	});

	it("leaves the old set alone on a shortfall and keeps what was accepted", async () => {
		const dirs = await publishedRepo();
		const before = await publishedFiles(dirs);
		const outage: MockResponse = {
			throws: new ProviderRequestError("no credentials", {
				status: null,
				retryable: false,
			}),
		};
		const result = await replace(dirs, architect(accepted, outage), {
			count: 3,
		});
		expect(result.replaced).toBe(false);
		expect(result.message).toContain("1 of 3");
		const staged = path.join(result.stagingRoot, "puzzles");
		expect(result.message).toContain(staged);
		expect(await publishedFiles(dirs)).toEqual(before);
		// Nothing uncommitted either, so the next --replace-all is not refused.
		expect(git(dirs, "status", "--porcelain")).toBe("");
		expect(Object.keys(await snapshot(result.stagingRoot))).toEqual([
			"generation/001.meta.json",
			"generation/runs/new-run.json",
			"puzzles/001.json",
		]);
	});

	it.each<[string, (dirs: TempDirs) => void, string]>([
		[
			"committed",
			(dirs) => {
				writeFileSync(path.join(dirs.puzzlesDir, "005.json"), "{}");
				git(dirs, "add", "-A");
				git(dirs, "commit", "-q", "-m", "another puzzle");
			},
			"changed during the run",
		],
		[
			"edited",
			(dirs) => writeFileSync(path.join(dirs.puzzlesDir, "003.json"), "{}"),
			"uncommitted changes",
		],
	])(
		"does not swap when a puzzle is %s during the run",
		async (_, change, why) => {
			const dirs = await publishedRepo();
			const provider = architect(() => {
				change(dirs);
				return { output: SAMPLE_ARCHITECT_OUTPUT };
			});
			const result = await replace(dirs, provider, { count: 1 });
			expect(result.replaced).toBe(false);
			expect(result.message).toContain(why);
			expect(
				await readFile(path.join(dirs.puzzlesDir, "001.json"), "utf8"),
			).toContain("old 1");
			expect(
				existsSync(path.join(result.stagingRoot, "puzzles/001.json")),
			).toBe(true);
		},
	);

	it.each(["text", "pictogram"] as const)(
		"changes nothing in a dry run (%s)",
		async (tiles) => {
			const dirs = await publishedRepo();
			const before = await snapshot(dirs.root);
			const result = await replace(dirs, createFixtureProvider(tiles), {
				dryRun: true,
				tiles,
			});
			expect(result.replaced).toBe(false);
			expect(result.batch.lines.map((line) => line.id)).toEqual([1, 2]);
			expect(await snapshot(dirs.root)).toEqual(before);
			expect(existsSync(result.stagingRoot)).toBe(false);
		},
	);
});

describe("swapPublishedSet", () => {
	it("puts every file back when a move fails halfway", async () => {
		const dirs = await publishedRepo();
		const before = await publishedFiles(dirs);
		const root = path.join(dirs.root, "staging", "broken");
		await seedPuzzle(path.join(root, "puzzles"), 1, { notes: "new 1" });
		await seedMeta(path.join(root, "generation"), 1);
		const line = (id: number) => ({
			id,
			puzzlePath: repoPath(path.join(root, "puzzles", `00${id}.json`)),
			metaPath: repoPath(path.join(root, "generation", `00${id}.meta.json`)),
		});
		const result = swapPublishedSet(dirs, await readPublishedSet(dirs), {
			root,
			// 002 was never staged, so its move fails after 001 is in place.
			runLog: { runId: "broken", results: [line(1), line(2)] } as RunLog,
		});
		expect(result.ok).toBe(false);
		expect(await publishedFiles(dirs)).toEqual(before);
		expect(existsSync(path.join(root, "puzzles", "001.json"))).toBe(true);
	});
});
