import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { beforeEach, describe, expect, it } from "vitest";
import { planPublish } from "../src/cli/publish.js";
import { PACKAGE_DIR, REPO_ROOT } from "../src/config.js";
import {
	readRejectedIdeas,
	rejectedIdeasPath,
} from "../src/persistence/rejectedIdeas.js";
import { runBatch } from "../src/pipeline/runBatch.js";
import { fixtureVariant } from "../src/provider/fixtures.js";
import { createMockProvider } from "../src/provider/mock.js";
import {
	createTempDirs,
	groupAt,
	type TempDirs,
	testConfig,
	testDeps,
} from "./helpers.js";

let dirs: TempDirs;
let list: string;
beforeEach(async () => {
	dirs = await createTempDirs();
	await mkdir(dirs.generationDir);
	list = rejectedIdeasPath(dirs.generationDir);
});

describe("pnpm reject-idea", () => {
	const reject = async (...args: string[]) => {
		const config = JSON.parse(
			readFileSync(path.join(PACKAGE_DIR, "config.json"), "utf8"),
		);
		config.paths = {
			puzzles: dirs.puzzlesDir,
			generation: dirs.generationDir,
			staging: path.join(dirs.root, "staging"),
		};
		const file = path.join(dirs.root, "config.json");
		await writeFile(file, JSON.stringify(config));
		return promisify(execFile)(
			path.join(PACKAGE_DIR, "node_modules", ".bin", "tsx"),
			["src/cli/reject.ts", "--config", file, ...args],
			{ cwd: PACKAGE_DIR },
		);
	};

	it("adds an idea in one step, keeps them in order, and renews the reason of one it has", async () => {
		await reject("Romper el ___", "Se repite mucho.");
		// Two reviewers at once.
		await Promise.all([
			reject("Echar la ___", "No se dice en México."),
			reject("  ¡Romper él!  ", "Muy vista."),
		]);
		expect(await readFile(list, "utf8")).toBe(
			`${JSON.stringify(
				[
					{ idea: "¡Romper él!", reason: "Muy vista." },
					{ idea: "Echar la ___", reason: "No se dice en México." },
				],
				null,
				"\t",
			)}\n`,
		);
	});

	it("asks for both the idea and its reason", async () => {
		await expect(reject("Echar la ___")).rejects.toMatchObject({
			code: 2,
			stderr: expect.stringContaining("Give an idea and a reason"),
		});
		expect(await readRejectedIdeas(dirs.generationDir)).toEqual([]);
	});

	it("refuses an idea without letters or digits, which would replace any other like it", async () => {
		await expect(reject("___ 🐭!", "Muy vista.")).rejects.toMatchObject({
			code: 2,
			stderr: expect.stringContaining('"___ 🐭!" has no letters or digits'),
		});
		expect(await readRejectedIdeas(dirs.generationDir)).toEqual([]);
	});
});

describe("the list", () => {
	it("is committed, can be read, and is published with the puzzles", async () => {
		const generation = path.join(REPO_ROOT, "generation");
		expect(Array.isArray(await readRejectedIdeas(generation))).toBe(true);
		const file = path.relative(REPO_ROOT, rejectedIdeasPath(generation));
		expect(planPublish(` M ${file}`).toStage).toEqual([file]);
	});

	it("stops a run before any model call when it is broken", async () => {
		await writeFile(list, '[{ "idea": "Echar la ___" }]');
		const provider = createMockProvider();
		await expect(
			runBatch(testDeps(provider, testConfig(dirs)), {
				count: 1,
				dryRun: true,
			}),
		).rejects.toThrow("rejected-ideas.json should be a list");
		expect(provider.calls).toEqual([]);
	});

	it("reaches the architect as soon as it changes, and never the solver", async () => {
		const idea = "Echar la ___";
		const bad = structuredClone(fixtureVariant(1));
		groupAt(bad.candidate, 3).category = idea;
		const fixtures = [fixtureVariant(0), bad, fixtureVariant(2)];
		const provider = createMockProvider({
			architect: fixtures.map(({ candidate }, call) => () => {
				// The first puzzle is under review while the second one is made.
				if (call === 1)
					writeFileSync(
						list,
						JSON.stringify([{ idea, reason: "No se dice en México." }]),
					);
				return { output: candidate };
			}),
			solver: [fixtureVariant(0), fixtureVariant(2)].map(({ solver }) => ({
				output: solver,
			})),
		});
		const batch = await runBatch(testDeps(provider, testConfig(dirs)), {
			count: 2,
			dryRun: false,
		});
		expect(batch.lines.map(({ ok, attempts }) => [ok, attempts])).toEqual([
			[true, 1],
			[true, 2],
		]);
		const [, second, retry] = provider.callsFor("architect");
		expect(second?.messages[0]?.content).not.toContain(idea);
		expect(retry?.messages[0]?.content).toContain(
			`- ${idea}: No se dice en México.`,
		);
		expect(retry?.messages.at(-1)?.content).toContain("[idea-rejected]");
		expect(JSON.stringify(provider.callsFor("solver"))).not.toContain("Echar");
	});
});
