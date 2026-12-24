import { writeFileSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PACKAGE_DIR } from "../src/config.js";
import { normalizeEntry } from "../src/game.js";
import { repoPath } from "../src/persistence/output.js";
import { generatePuzzle } from "../src/pipeline/generatePuzzle.js";
import { runBatch } from "../src/pipeline/runBatch.js";
import { loadDifficultyPrompt, loadTilesPrompt } from "../src/prompts.js";
import {
	createFixtureProvider,
	fixtureVariant,
	SAMPLE_ARCHITECT_OUTPUT,
	SAMPLE_JUDGE_OUTPUT_APPROVE,
	SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT,
	SAMPLE_PICTOGRAM_SOLVER_OUTPUT_EXACT,
} from "../src/provider/fixtures.js";
import { createMockProvider, type MockResponse } from "../src/provider/mock.js";
import { ProviderRequestError } from "../src/provider/types.js";
import { type ArchitectOutput, PuzzleSchema } from "../src/schema/puzzle.js";
import {
	anyDay,
	cloneCandidate,
	createTempDirs,
	groupAt,
	groupWords,
	pick,
	publishedPuzzle,
	seedMeta,
	seedPuzzle,
	snapshot,
	solverGroup,
	solverReport,
	testConfig,
	testDeps,
	upper,
} from "./helpers.js";

const PRICED_MODEL = "claude-opus-5-6";

function mock(options: {
	architect?: MockResponse[];
	solver?: MockResponse[];
	judge?: MockResponse[];
}) {
	return createMockProvider({
		// A different puzzle on every call, each solved exactly.
		architect: options.architect ?? [
			(_, call) => ({ output: fixtureVariant(call).candidate }),
		],
		solver: options.solver ?? [
			(_, call) => ({ output: fixtureVariant(call).solver }),
		],
		judge: options.judge ?? [{ output: SAMPLE_JUDGE_OUTPUT_APPROVE }],
		repeatLast: true,
		model: PRICED_MODEL,
	});
}

describe("generatePuzzle", () => {
	it("accepts a clean candidate on the first attempt and never shows the solver the solution", async () => {
		const dirs = await createTempDirs();
		const provider = mock({});
		const result = await generatePuzzle(testDeps(provider, testConfig(dirs)), {
			id: 7,
			plan: anyDay,
			output: null,
			runId: "run-1",
		});
		expect(result.ok).toBe(true);
		if (!result.ok) {
			return;
		}
		expect(result.puzzle.id).toBe(7);
		expect(result.puzzle.groups.map((group) => group.difficulty)).toEqual([
			"yellow",
			"green",
			"blue",
			"purple",
		]);
		expect(result.puzzle.words.map(normalizeEntry).sort()).toEqual(
			SAMPLE_ARCHITECT_OUTPUT.groups
				.flatMap((group) => group.words)
				.map(normalizeEntry)
				.sort(),
		);
		expect(result.meta.attempts).toHaveLength(1);
		expect(result.meta.attempts[0]?.decision).toBe("accepted");
		expect(result.meta.summary.costUsd).toBeGreaterThan(0);
		expect(result.meta.config.models.architect).toBe(PRICED_MODEL);

		expect(provider.callsFor("judge")).toHaveLength(0);
		const solverCall = provider.callsFor("solver")[0];
		expect(solverCall?.messages).toHaveLength(1);
		const shown = solverCall?.messages[0]?.content ?? "";
		expect(shown).toContain("GUITARRA");
		expect(shown).not.toContain("Guitarra");
		for (const group of SAMPLE_ARCHITECT_OUTPUT.groups) {
			expect(shown).not.toContain(group.category);
			expect(shown).not.toContain(group.difficulty);
		}
		expect(solverCall?.system).not.toBe(
			provider.callsFor("architect")[0]?.system,
		);
	});

	it("stamps the configured tier on the puzzle and records the addendum it ran with", async () => {
		const dirs = await createTempDirs();
		const provider = mock({});
		const config = testConfig(dirs, (raw) => {
			(raw.output as { difficulty: string }).difficulty = "easy";
		});
		const result = await generatePuzzle(testDeps(provider, config), {
			id: 7,
			plan: anyDay,
			output: null,
			runId: "run-tier",
		});
		expect(result.ok).toBe(true);
		if (!result.ok) {
			return;
		}
		// The fixture architect answered "hard"; the pipeline's tier wins.
		expect(SAMPLE_ARCHITECT_OUTPUT.difficulty).toBe("hard");
		expect(result.puzzle.difficulty).toBe("easy");
		const addendum = loadDifficultyPrompt(PACKAGE_DIR, "easy", "v1");
		expect(result.meta.config.difficulty).toEqual({
			tier: "easy",
			promptVersion: "v1",
			promptSha256: addendum.sha256,
		});
		expect(result.meta.config.scoring.misdirection.falseGroup).toBe(0);
		const architectCall = provider.callsFor("architect")[0];
		expect(architectCall?.system.endsWith(addendum.text)).toBe(true);
		expect(architectCall?.system).toContain("# Role");
		expect(architectCall?.messages[0]?.content).toContain(
			'`difficulty` is "easy"',
		);
		expect(architectCall?.messages[0]?.content).toContain(
			"false-group and reinterpretation optional",
		);
		// The solver stays blind to the tier as well.
		const solverCall = provider.callsFor("solver")[0];
		expect(solverCall?.system).not.toContain("tier");
		expect(solverCall?.messages[0]?.content).not.toMatch(/easy|tier/i);
	});

	it("warns, judges and still accepts an easy puzzle the solver could not finish", async () => {
		const dirs = await createTempDirs();
		const candidate = cloneCandidate();
		const blue = groupWords(candidate, "blue");
		const purple = groupWords(candidate, "purple");
		const partial = solverReport(
			[
				solverGroup(upper(groupWords(candidate, "yellow")), {
					estimatedDifficulty: "yellow",
				}),
				solverGroup(upper(groupWords(candidate, "green")), {
					estimatedDifficulty: "green",
				}),
				solverGroup(upper([...blue.slice(0, 2), ...purple.slice(0, 2)]), {
					confidence: 0.3,
				}),
				solverGroup(upper([...blue.slice(2), ...purple.slice(2)]), {
					confidence: 0.3,
				}),
			],
			{ complete: false },
		);
		const provider = mock({ solver: [{ output: partial }] });
		const config = testConfig(dirs, (raw) => {
			(raw.output as { difficulty: string }).difficulty = "easy";
		});
		const result = await generatePuzzle(testDeps(provider, config), {
			id: 1,
			plan: anyDay,
			output: null,
			runId: "run",
		});
		expect(result.ok).toBe(true);
		if (!result.ok) {
			return;
		}
		const attempt = result.meta.attempts[0];
		expect(attempt?.reconciliation?.status).toBe("partial");
		expect(attempt?.reconciliation?.expectedMisses).toEqual(["blue", "purple"]);
		expect(attempt?.reconciliation?.warnings).toHaveLength(2);
		expect(attempt?.reconciliation?.warnings[0]).toContain("Tier easy");
		const judgeCall = provider.callsFor("judge")[0];
		expect(judgeCall?.messages[0]?.content).toContain(
			"Commissioned tier: easy",
		);
		expect(judgeCall?.messages[0]?.content).toContain(
			"# Difficulty tier: easy",
		);
		expect(judgeCall?.messages[0]?.content).toContain("tierWarnings");
	});

	it("stops at the attempt cap when every candidate fails structural validation", async () => {
		const dirs = await createTempDirs();
		const broken = cloneCandidate();
		const purple = groupAt(broken, 3);
		purple.words = purple.words.slice(0, 3);
		const provider = mock({ architect: [{ output: broken }] });
		const config = testConfig(dirs, (raw) => {
			raw.maxAttempts = 3;
		});
		const result = await generatePuzzle(testDeps(provider, config), {
			id: 1,
			plan: anyDay,
			output: null,
			runId: "run",
		});
		expect(result.ok).toBe(false);
		if (result.ok) {
			return;
		}
		expect(result.failure.reason).toBe("max-attempts-exhausted");
		expect(result.failure.attempts).toHaveLength(3);
		expect(
			result.failure.attempts.every(
				(attempt) => attempt.decision === "rejected-structural",
			),
		).toBe(true);
		expect(provider.callsFor("architect")).toHaveLength(3);
		expect(provider.callsFor("solver")).toHaveLength(0);
		const secondRequest = provider.callsFor("architect")[1];
		expect(secondRequest?.messages.map((message) => message.role)).toEqual([
			"user",
			"assistant",
			"user",
		]);
		expect(secondRequest?.messages[2]?.content).toContain("[group-size]");
	});

	it("leaves out a decoy without words, unless the tier's minimums need it", async () => {
		const dirs = await createTempDirs();
		const { misdirection } = testConfig(dirs).scoring;
		const generate = async (candidate: ArchitectOutput) => {
			const provider = mock({
				architect: [{ output: candidate }, { output: SAMPLE_ARCHITECT_OUTPUT }],
			});
			const result = await generatePuzzle(
				testDeps(provider, testConfig(dirs)),
				{ id: 1, plan: anyDay, output: null, runId: "run-decoys" },
			);
			if (!result.ok) throw new Error(result.failure.reason);
			return result;
		};

		const extra = cloneCandidate();
		extra.misdirections.splice(1, 0, {
			...pick(extra.misdirections, 0),
			words: [" "],
		});
		const accepted = await generate(extra);
		expect(accepted.meta.attempts).toHaveLength(1);
		expect(accepted.puzzle.misdirections).toEqual(
			SAMPLE_ARCHITECT_OUTPUT.misdirections,
		);

		// Emptied instead of added: the hard tier wants every ambiguous word.
		const needed = cloneCandidate();
		const ambiguous = needed.misdirections.filter(
			({ type }) => type === "ambiguous",
		);
		for (const decoy of ambiguous.slice(misdirection.ambiguous - 1))
			decoy.words = [];
		const retried = await generate(needed);
		expect(retried.meta.attempts).toHaveLength(2);
		expect(retried.meta.attempts[0]?.feedback).toMatch(
			/misdirections\.\d+\.words: /,
		);
	});

	it("treats an unparseable model reply as a failed attempt and recovers on the next one", async () => {
		const dirs = await createTempDirs();
		const provider = mock({
			architect: [
				{ output: { nonsense: true } },
				{ output: SAMPLE_ARCHITECT_OUTPUT },
			],
		});
		const result = await generatePuzzle(testDeps(provider, testConfig(dirs)), {
			id: 1,
			plan: anyDay,
			output: null,
			runId: "run",
		});
		expect(result.ok).toBe(true);
		if (!result.ok) {
			return;
		}
		expect(result.meta.attempts.map((attempt) => attempt.decision)).toEqual([
			"invalid-output",
			"accepted",
		]);
		expect(result.meta.attempts[0]?.architect?.error?.kind).toBe(
			"provider-output",
		);
		expect(result.meta.summary.acceptedAttempt).toBe(2);
	});

	it("retries after a retryable provider error", async () => {
		const dirs = await createTempDirs();
		const provider = mock({
			architect: [
				{
					throws: new ProviderRequestError("rate limited", {
						status: 429,
						retryable: true,
					}),
				},
				{ output: SAMPLE_ARCHITECT_OUTPUT },
			],
		});
		const result = await generatePuzzle(testDeps(provider, testConfig(dirs)), {
			id: 1,
			plan: anyDay,
			output: null,
			runId: "run",
		});
		expect(result.ok).toBe(true);
		if (!result.ok) {
			return;
		}
		expect(result.meta.attempts.map((attempt) => attempt.decision)).toEqual([
			"provider-error",
			"accepted",
		]);
		expect(result.meta.attempts[0]?.architect?.error?.status).toBe(429);
	});

	it("gives up immediately on a non-retryable provider error", async () => {
		const dirs = await createTempDirs();
		const provider = mock({
			architect: [
				{
					throws: new ProviderRequestError("bad key", {
						status: 401,
						retryable: false,
					}),
				},
			],
		});
		const result = await generatePuzzle(testDeps(provider, testConfig(dirs)), {
			id: 1,
			plan: anyDay,
			output: null,
			runId: "run",
		});
		expect(result.ok).toBe(false);
		if (result.ok) {
			return;
		}
		expect(result.failure.fatal).toBe(true);
		expect(result.failure.reason).toBe("fatal-provider-error");
		expect(result.failure.attempts).toHaveLength(1);
	});

	it("rejects a solver-confirmed alternative solution, feeds it back, and accepts the revision", async () => {
		const dirs = await createTempDirs();
		const candidate = cloneCandidate();
		const yellow = groupWords(candidate, "yellow");
		const blue = groupWords(candidate, "blue");
		const alternative = solverReport([
			solverGroup(
				upper([pick(yellow, 0), pick(yellow, 1), pick(blue, 0), pick(blue, 3)]),
				{ category: "Instrumentos" },
			),
			solverGroup(
				upper([pick(yellow, 2), pick(yellow, 3), pick(blue, 1), pick(blue, 2)]),
				{ category: "Otros" },
			),
			solverGroup(upper(groupWords(candidate, "green"))),
			solverGroup(upper(groupWords(candidate, "purple"))),
		]);
		const provider = mock({
			solver: [{ output: alternative }, { output: fixtureVariant(1).solver }],
		});
		const config = testConfig(dirs, (raw) => {
			(raw.roles as { judge: { mode: string } }).judge.mode = "never";
		});
		const result = await generatePuzzle(testDeps(provider, config), {
			id: 1,
			plan: anyDay,
			output: null,
			runId: "run",
		});
		expect(result.ok).toBe(true);
		if (!result.ok) {
			return;
		}
		expect(result.meta.attempts.map((attempt) => attempt.decision)).toEqual([
			"rejected-hard",
			"accepted",
		]);
		expect(result.meta.attempts[0]?.reconciliation?.status).toBe(
			"alternative-complete-solution",
		);
		const feedback = result.meta.attempts[0]?.feedback ?? "";
		expect(feedback).toContain("Alternative complete solutions");
		const revision = provider.callsFor("architect")[1];
		expect(revision?.messages[1]?.role).toBe("assistant");
		expect(JSON.parse(revision?.messages[1]?.content ?? "{}")).toMatchObject({
			language: "es-MX",
		});
		expect(revision?.messages[2]?.content).toBe(feedback);
	});

	it("invokes the judge on a partial solve and can still accept the puzzle", async () => {
		const dirs = await createTempDirs();
		const candidate = cloneCandidate();
		const blue = groupWords(candidate, "blue");
		const purple = groupWords(candidate, "purple");
		const partial = solverReport([
			solverGroup(upper(groupWords(candidate, "yellow")), {
				estimatedDifficulty: "yellow",
			}),
			solverGroup(upper(groupWords(candidate, "green")), {
				estimatedDifficulty: "green",
			}),
			solverGroup(upper([...blue.slice(0, 2), ...purple.slice(0, 2)]), {
				confidence: 0.3,
			}),
			solverGroup(upper([...blue.slice(2), ...purple.slice(2)]), {
				confidence: 0.3,
			}),
		]);
		const provider = mock({ solver: [{ output: partial }] });
		const result = await generatePuzzle(testDeps(provider, testConfig(dirs)), {
			id: 1,
			plan: anyDay,
			output: null,
			runId: "run",
		});
		expect(provider.callsFor("judge")).toHaveLength(1);
		expect(result.ok).toBe(true);
		if (!result.ok) {
			return;
		}
		expect(result.meta.attempts[0]?.reconciliation?.status).toBe("partial");
		expect(result.meta.attempts[0]?.judgeOutput).not.toBeNull();
		expect(result.meta.summary.judgeInvoked).toBe(true);
		const judgeCall = provider.callsFor("judge")[0];
		expect(judgeCall?.messages[0]?.content).toContain("Intended solution");
	});
});

describe("runBatch", () => {
	it("writes puzzle, metadata and run log with ids continuing past the published set", async () => {
		const dirs = await createTempDirs();
		await seedPuzzle(dirs.puzzlesDir, 1);
		await seedPuzzle(dirs.puzzlesDir, 2);
		await seedPuzzle(dirs.puzzlesDir, 901, {
			notes: "placeholder de desarrollo",
		});
		const provider = mock({});
		const config = testConfig(dirs);
		const batch = await runBatch(testDeps(provider, config), {
			count: 2,
			dryRun: false,
			runId: "batch-1",
		});

		expect(batch.startingId).toBe(3);
		expect(batch.lines.map((line) => line.id)).toEqual([3, 4]);
		expect(batch.totals.accepted).toBe(2);
		expect(batch.totals.costUsd).toBeGreaterThan(0);
		expect(batch.totals.usage.inputTokens).toBe(provider.calls.length * 1000);

		const files = (await readdir(dirs.puzzlesDir)).sort();
		expect(files).toEqual([
			"001.json",
			"002.json",
			"003.json",
			"004.json",
			"901.json",
		]);
		const raw = await readFile(path.join(dirs.puzzlesDir, "003.json"), "utf8");
		expect(raw.endsWith("\n")).toBe(true);
		const written = JSON.parse(raw) as Record<string, unknown>;
		expect(Object.keys(written)).toEqual([
			"id",
			"language",
			"difficulty",
			"date",
			"words",
			"groups",
			"misdirections",
			"validation",
		]);
		expect(PuzzleSchema.parse(written).id).toBe(3);
		const metaFiles = (await readdir(dirs.generationDir)).sort();
		expect(metaFiles).toEqual(["003.meta.json", "004.meta.json", "runs"]);
		expect(batch.runLogPath).toBe(
			path.join(dirs.generationDir, "runs", "batch-1.json"),
		);
		const runLog = JSON.parse(
			await readFile(batch.runLogPath ?? "", "utf8"),
		) as {
			context: { existingPuzzleCount: number };
			results: { puzzlePath: string; metaPath: string }[];
		};
		expect(runLog.context.existingPuzzleCount).toBe(2);
		expect(runLog.results[0]).toMatchObject({
			puzzlePath: repoPath(path.join(dirs.puzzlesDir, "003.json")),
			metaPath: repoPath(path.join(dirs.generationDir, "003.meta.json")),
		});

		// The architect knows every category and word in use, the first puzzle of the batch included.
		const [first, second] = provider
			.callsFor("architect")
			.map((call) => call.messages[0]?.content ?? "");
		for (const id of [1, 2]) {
			for (const group of publishedPuzzle(id).groups) {
				expect(first).toContain(`- ${group.category}\n`);
				for (const word of group.words) expect(first).toContain(word);
			}
		}
		expect(first).not.toContain("Tienen teclas\n");
		expect(second).toContain("- Tienen teclas\n");
		expect(second).toContain("Piano, Piano 102, Piano 103");
	});

	it("rejects a candidate that repeats a published puzzle or one accepted earlier in the batch, and says what", async () => {
		const dirs = await createTempDirs();
		await seedPuzzle(dirs.puzzlesDir, 1);
		const fresh = (n: number) => ({ output: fixtureVariant(n).candidate });
		const provider = mock({
			// #1 is published as variant 101; #2 is the fixture itself.
			architect: [fresh(101), fresh(0), fresh(0), fresh(1)],
			solver: [
				{ output: fixtureVariant(0).solver },
				{ output: fixtureVariant(1).solver },
			],
		});
		const batch = await runBatch(testDeps(provider, testConfig(dirs)), {
			count: 2,
			dryRun: false,
			runId: "repeats",
		});
		expect(batch.lines.map((line) => [line.id, line.attempts])).toEqual([
			[2, 2],
			[3, 2],
		]);
		const feedbackFor = (call: number) =>
			provider.callsFor("architect")[call]?.messages.at(-1)?.content ?? "";
		expect(feedbackFor(1)).toContain(
			'[category-reused] Category "Tienen teclas 102" (blue) was already used in puzzle #1',
		);
		expect(feedbackFor(3)).toContain(
			'[category-reused] Category "Tienen teclas" (blue) was already used in puzzle #2',
		);
		expect(feedbackFor(3)).toContain(
			"[words-reused] 16 entries were already used in earlier puzzles, and at most 2 may be:",
		);
		expect(feedbackFor(3)).toContain('"Piano" (#2)');

		// A repeat never costs a solver call, and the solver never hears of it.
		expect(provider.callsFor("solver")).toHaveLength(2);
		for (const { system, messages } of provider.callsFor("solver")) {
			const seen = `${system}\n${messages.map((m) => m.content).join("\n")}`;
			expect(seen).not.toMatch(/ 102|teclas|reused|already used/i);
		}
	});

	it("adds after the highest number in use and leaves every existing file alone", async () => {
		const dirs = await createTempDirs();
		// Gaps at 3-4, a meta file whose puzzle was deleted by hand, a placeholder.
		for (const id of [1, 2, 5, 901]) await seedPuzzle(dirs.puzzlesDir, id);
		for (const id of [1, 2, 5, 7]) await seedMeta(dirs.generationDir, id);
		const before = await snapshot(dirs.root);
		const batch = await runBatch(testDeps(mock({}), testConfig(dirs)), {
			count: 2,
			dryRun: false,
			runId: "add",
		});
		expect(batch.lines.map((line) => line.id)).toEqual([8, 9]);
		const after = await snapshot(dirs.root);
		expect(after).toMatchObject(before);
		expect(Object.keys(after).filter((file) => !(file in before))).toEqual([
			"generation/008.meta.json",
			"generation/009.meta.json",
			"generation/runs/add.json",
			"puzzles/008.json",
			"puzzles/009.json",
			// Empty: the lock of the last save, in the gitignored staging folder.
			"staging/save.2.lock",
		]);
	});

	it("moves to the next free number when a puzzle or meta file appears during the run", async () => {
		const dirs = await createTempDirs();
		await seedPuzzle(dirs.puzzlesDir, 1);
		await mkdir(dirs.generationDir, { recursive: true });
		const taken: [string, string][] = [
			[path.join(dirs.puzzlesDir, "002.json"), "a puzzle from another run"],
			[path.join(dirs.generationDir, "004.meta.json"), "a stray meta file"],
		];
		const provider = mock({
			architect: taken.map(([file, text]) => (_, call) => {
				writeFileSync(file, text);
				return { output: fixtureVariant(call).candidate };
			}),
		});
		const batch = await runBatch(testDeps(provider, testConfig(dirs)), {
			count: 2,
			dryRun: false,
			runId: "race",
		});
		expect(batch.lines.map((line) => line.id)).toEqual([3, 5]);
		for (const [file, text] of taken) {
			expect(await readFile(file, "utf8")).toBe(text);
		}
		expect((await readdir(dirs.puzzlesDir)).sort()).toEqual([
			"001.json",
			"002.json",
			"003.json",
			"005.json",
		]);
		for (const id of [3, 5]) {
			const name = `00${id}`;
			const puzzle = await readFile(
				path.join(dirs.puzzlesDir, `${name}.json`),
				"utf8",
			);
			const meta = await readFile(
				path.join(dirs.generationDir, `${name}.meta.json`),
				"utf8",
			);
			expect(JSON.parse(puzzle)).toMatchObject({ id });
			expect(JSON.parse(meta)).toMatchObject({ id });
		}
	});

	it("writes nothing in a dry run", async () => {
		const dirs = await createTempDirs();
		const batch = await runBatch(testDeps(mock({}), testConfig(dirs)), {
			count: 1,
			dryRun: true,
		});
		expect(batch.totals.accepted).toBe(1);
		expect(batch.runLogPath).toBeNull();
		await expect(readdir(dirs.puzzlesDir)).rejects.toThrow();
		await expect(readdir(dirs.generationDir)).rejects.toThrow();
	});

	it("does not consume an id for a failed puzzle and stops on fatal errors", async () => {
		const dirs = await createTempDirs();
		const broken = cloneCandidate();
		groupAt(broken, 0).words[0] = "Flauta";
		const provider = mock({
			architect: [
				{ output: broken },
				{ output: broken },
				{ output: SAMPLE_ARCHITECT_OUTPUT },
				{
					throws: new ProviderRequestError("no credentials", {
						status: null,
						retryable: false,
					}),
				},
			],
		});
		const config = testConfig(dirs, (raw) => {
			raw.maxAttempts = 2;
		});
		const batch = await runBatch(testDeps(provider, config), {
			count: 3,
			dryRun: false,
			runId: "batch-2",
		});
		expect(batch.lines.map((line) => [line.id, line.ok])).toEqual([
			[1, false],
			[1, true],
			[2, false],
		]);
		expect(batch.totals).toMatchObject({ accepted: 1, failed: 2 });
		expect((await readdir(dirs.puzzlesDir)).sort()).toEqual(["001.json"]);
	});
});

describe("pictogram puzzles", () => {
	const pictogramConfig = (dirs: Awaited<ReturnType<typeof createTempDirs>>) =>
		testConfig(dirs, (raw) => {
			// The config's default tier is hard; `--tiles pictogram` wins.
			(raw.output as { tiles: string }).tiles = "pictogram";
		});
	const pictogram = SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT;
	const labels = pictogram.labels ?? [];

	it("writes a medium puzzle with its labels, keeps the solver blind to the names and briefs the judge", async () => {
		const dirs = await createTempDirs();
		// Purple missed, so the judge runs.
		const blue = groupWords(pictogram, "blue");
		const purple = groupWords(pictogram, "purple");
		const partial = solverReport(
			[
				solverGroup(groupWords(pictogram, "yellow"), {
					estimatedDifficulty: "yellow",
				}),
				solverGroup(groupWords(pictogram, "green"), {
					estimatedDifficulty: "green",
				}),
				solverGroup([...blue.slice(0, 2), ...purple.slice(0, 2)], {
					confidence: 0.3,
				}),
				solverGroup([...blue.slice(2), ...purple.slice(2)], {
					confidence: 0.3,
				}),
			],
			{ complete: false },
		);
		const provider = createMockProvider({
			architect: [{ output: pictogram }],
			solver: [{ output: partial }],
			judge: [{ output: SAMPLE_JUDGE_OUTPUT_APPROVE }],
			repeatLast: true,
			model: PRICED_MODEL,
		});
		const config = pictogramConfig(dirs);
		expect(config.output.difficulty).toBe("medium");
		const batch = await runBatch(testDeps(provider, config), {
			count: 1,
			dryRun: false,
			runId: "picto",
		});
		expect(batch.totals.accepted).toBe(1);

		const written = JSON.parse(
			await readFile(path.join(dirs.puzzlesDir, "001.json"), "utf8"),
		) as Record<string, unknown>;
		expect(Object.keys(written)).toEqual([
			"id",
			"language",
			"difficulty",
			"tiles",
			"date",
			"words",
			"groups",
			"labels",
			"misdirections",
			"validation",
		]);
		expect(written.difficulty).toBe("medium");
		expect(written.tiles).toBe("pictogram");
		expect(written.labels).toEqual(
			Object.fromEntries(labels.map(({ glyph, label }) => [glyph, label])),
		);
		expect(PuzzleSchema.parse(written).tiles).toBe("pictogram");

		const solverCall = provider.callsFor("solver")[0];
		const shown = solverCall?.messages[0]?.content ?? "";
		expect(shown).toContain("pictogram");
		for (const glyph of pictogram.words) expect(shown).toContain(glyph);
		for (const { label } of labels) expect(shown).not.toContain(label);
		for (const group of pictogram.groups)
			expect(shown).not.toContain(group.category);
		expect(solverCall?.system).not.toContain("# Tiles");

		const architectCall = provider.callsFor("architect")[0];
		const system = architectCall?.system ?? "";
		expect(system.indexOf("# Difficulty tier: medium")).toBeGreaterThan(0);
		expect(system.indexOf("# Tiles: pictogram")).toBeGreaterThan(
			system.indexOf("# Difficulty tier: medium"),
		);
		expect(architectCall?.messages[0]?.content).toContain("`labels`");

		const judgeCall = provider.callsFor("judge")[0];
		const briefing = judgeCall?.messages[0]?.content ?? "";
		expect(briefing).toContain("## Tiles");
		expect(briefing).toContain("# Tiles: pictogram");
		expect(briefing).toContain('"labels"');
		expect(briefing).toContain("manzana");

		const meta = JSON.parse(
			await readFile(path.join(dirs.generationDir, "001.meta.json"), "utf8"),
		) as { config: { tiles: unknown; difficulty: { tier: string } } };
		expect(meta.config.tiles).toEqual({
			kind: "pictogram",
			promptVersion: "v2",
			promptSha256: loadTilesPrompt(PACKAGE_DIR, "pictogram", "v2").sha256,
		});
		expect(meta.config.difficulty.tier).toBe("medium");
	});

	it("rejects a glyph the font cannot draw and a missing label before any solver call, then accepts the fix", async () => {
		const dirs = await createTempDirs();
		const broken = structuredClone(pictogram);
		const swap = (word: string) => (word === "🍎" ? "🐦‍🔥" : word);
		broken.words = broken.words.map(swap);
		for (const group of broken.groups) group.words = group.words.map(swap);
		for (const misdirection of broken.misdirections)
			misdirection.words = misdirection.words.map(swap);
		broken.labels = (broken.labels ?? [])
			.map((label) => ({ ...label, glyph: swap(label.glyph) }))
			.filter((label) => label.glyph !== "🍌");
		const provider = createMockProvider({
			architect: [{ output: broken }, { output: pictogram }],
			solver: [{ output: SAMPLE_PICTOGRAM_SOLVER_OUTPUT_EXACT }],
			judge: [{ output: SAMPLE_JUDGE_OUTPUT_APPROVE }],
			repeatLast: true,
			model: PRICED_MODEL,
		});
		const result = await generatePuzzle(
			testDeps(provider, pictogramConfig(dirs)),
			{ id: 9, plan: anyDay, output: null, runId: "picto-retry" },
		);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.meta.attempts.map((attempt) => attempt.decision)).toEqual([
			"rejected-structural",
			"accepted",
		]);
		const feedback = result.meta.attempts[0]?.feedback ?? "";
		expect(feedback).toContain("[pictogram-invalid]");
		expect(feedback).toContain("emoji sequence");
		expect(feedback).toContain("[label-missing]");
		expect(provider.callsFor("solver")).toHaveLength(1);
		expect(result.puzzle.labels?.["🍌"]).toBe("plátano");
	});

	it("keeps whole --mock batches acceptable, whatever is published", async () => {
		const dirs = await createTempDirs();
		await mkdir(dirs.puzzlesDir, { recursive: true });
		await writeFile(
			path.join(dirs.puzzlesDir, "001.json"),
			JSON.stringify({ ...SAMPLE_ARCHITECT_OUTPUT, id: 1 }),
		);
		for (const [tiles, config] of [
			["pictogram", pictogramConfig(dirs)],
			["text", testConfig(dirs)],
		] as const) {
			const batch = await runBatch(
				testDeps(createFixtureProvider(tiles), config),
				{ count: 5, dryRun: true, mock: true },
			);
			expect(batch.totals).toMatchObject({ accepted: 5, failed: 0 });
		}
	});
});
