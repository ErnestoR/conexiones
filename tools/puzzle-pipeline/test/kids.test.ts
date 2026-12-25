import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	ConfigError,
	type ConfigOverrides,
	PACKAGE_DIR,
	type ResolvedConfig,
	resolveConfig,
} from "../src/config.js";
import { batchType, pickDate, startingWorlds } from "../src/days.js";
import { validatePuzzleFile } from "../src/game.js";
import { addRejectedIdea } from "../src/persistence/rejectedIdeas.js";
import { backfillClues } from "../src/pipeline/backfillClues.js";
import { runBatch } from "../src/pipeline/runBatch.js";
import { loadPrompts } from "../src/prompts.js";
import {
	createFixtureProvider,
	fixtureVariant,
	SAMPLE_JUDGE_OUTPUT_APPROVE,
} from "../src/provider/fixtures.js";
import {
	createMockProvider,
	type MockProviderOptions,
} from "../src/provider/mock.js";
import type { JudgeOutput } from "../src/schema/judge.js";
import type { Puzzle } from "../src/schema/puzzle.js";
import {
	createTempDirs,
	publishedPuzzle,
	seedPuzzle,
	type TempDirs,
	testConfig,
	testDeps,
} from "./helpers.js";

function kidsConfig(
	dirs: TempDirs,
	overrides: ConfigOverrides = {},
): ResolvedConfig {
	return resolveConfig(JSON.parse(JSON.stringify(testConfig(dirs))), {
		packageDir: PACKAGE_DIR,
		configPath: "test-config.json",
		overrides: { audience: "kids", ...overrides },
	});
}

const APPROVED: JudgeOutput = {
	...SAMPLE_JUDGE_OUTPUT_APPROVE,
	unfamiliarEntries: [],
};
const { candidate, solver } = fixtureVariant(0);
const DAY = { on: "2026-12-26" };

/** One kids puzzle through a scripted run; the last answer of each role repeats. */
async function run(
	script: MockProviderOptions,
	overrides: ConfigOverrides = {},
	prepare: (dirs: TempDirs) => Promise<void> = async () => {},
) {
	const dirs = await createTempDirs();
	await prepare(dirs);
	const provider = createMockProvider({
		architect: [{ output: candidate }],
		solver: [{ output: solver }],
		judge: [{ output: APPROVED }],
		repeatLast: true,
		...script,
	});
	const config = kidsConfig(dirs, { maxAttempts: 1, ...overrides });
	const batch = await runBatch(testDeps(provider, config), {
		count: 1,
		dryRun: false,
		days: DAY,
	});
	return { batch, dirs, provider };
}

describe("--audience kids", () => {
	it("is easy with any tiles, always asks the judge, and has settings of its own", async () => {
		const dirs = await createTempDirs();
		for (const tiles of ["text", "pictogram"] as const) {
			const config = kidsConfig(dirs, { tiles });
			expect(config.output).toMatchObject({
				audience: "kids",
				difficulty: "easy",
				tiles,
			});
			expect(config.roles.judge.mode).toBe("always");
			expect(config.validation.maxReusedWords).toBe(4);
			expect(batchType(config)).toBe("kids");
		}
		const { weights } = kidsConfig(dirs).scoring;
		expect(weights.vocabularyAccessibility).toBe(
			Math.max(...Object.values(weights)),
		);
		expect(testConfig(dirs).output).not.toHaveProperty("audience");
		expect(testConfig(dirs).validation.maxReusedWords).toBe(2);
	});

	it("refuses another tier, and a run without the judge", async () => {
		const dirs = await createTempDirs();
		expect(() => kidsConfig(dirs, { difficulty: "medium" })).toThrow(
			/always easy.*--difficulty medium/,
		);
		expect(() => kidsConfig(dirs, { judgeMode: "never" })).toThrow(ConfigError);
		expect(kidsConfig(dirs, { difficulty: "easy" }).output.difficulty).toBe(
			"easy",
		);
	});

	it("has its own prompts, but for the blind solver", async () => {
		const dirs = await createTempDirs();
		const names = (config: ResolvedConfig) =>
			Object.values(
				loadPrompts({
					...config,
					commission: { subject: "Navidad", theme: null },
				}),
			).map((prompt) => prompt?.name);
		expect(names(kidsConfig(dirs, { tiles: "pictogram" }))).toEqual([
			"architect.kids",
			"solver",
			"judge.kids",
			"clues.kids",
			"difficulty.kids",
			"tiles.pictogram.kids",
			"subject.kids",
		]);
		expect(names(testConfig(dirs))).toEqual([
			"architect",
			"solver",
			"judge",
			"clues",
			"difficulty.hard",
			undefined,
			"subject",
		]);
	});
});

describe("a kids puzzle", () => {
	it("is saved with its audience, valid for the game, and the solver is not told", async () => {
		const { batch, dirs, provider } = await run({});
		expect(batch.lines[0]).toMatchObject({ ok: true, date: DAY.on });
		const saved = JSON.parse(
			await readFile(path.join(dirs.puzzlesDir, "001.json"), "utf8"),
		);
		expect(Object.keys(saved).slice(0, 5)).toEqual([
			"id",
			"language",
			"audience",
			"difficulty",
			"date",
		]);
		expect(saved).toMatchObject({ audience: "kids", difficulty: "easy" });
		expect(validatePuzzleFile("001.json", saved)).toEqual([]);
		expect(batch.runLog?.config.audience).toBe("kids");
		expect(JSON.stringify(provider.callsFor("solver"))).not.toMatch(
			/kids|niñ|easy|children/i,
		);
	});

	it("can be made of pictograms", async () => {
		const dirs = await createTempDirs();
		const batch = await runBatch(
			testDeps(
				createFixtureProvider("pictogram"),
				kidsConfig(dirs, { tiles: "pictogram" }),
			),
			{ count: 1, dryRun: false, days: DAY },
		);
		expect(batch.lines[0]).toMatchObject({ ok: true });
		const saved = await readFile(
			path.join(dirs.puzzlesDir, "001.json"),
			"utf8",
		);
		expect(validatePuzzleFile("001.json", JSON.parse(saved))).toEqual([]);
	});

	it("is rejected for one entry that the players may not know, and the retry hears which", async () => {
		const unknown = {
			...APPROVED,
			unfamiliarEntries: [{ entry: "Acordeón", reason: "Few have seen one." }],
		};
		const { batch, provider } = await run(
			{
				architect: [
					{ output: candidate },
					{ output: fixtureVariant(1).candidate },
				],
				solver: [{ output: solver }, { output: fixtureVariant(1).solver }],
				judge: [{ output: unknown }, { output: APPROVED }],
			},
			{ maxAttempts: 2 },
		);
		expect(batch.lines[0]).toMatchObject({ ok: true, attempts: 2 });
		const retry = provider.callsFor("architect")[1]?.messages.at(-1)?.content;
		expect(retry).toContain("- Acordeón: Few have seen one.");
		expect(retry).toContain('[unfamiliar-entry]: players may not know "Acord');
	});

	it("is rejected when the blind solver misses a group", async () => {
		const [first, second, ...rest] = solver.solution;
		if (!first || !second) throw new Error("the fixture has four groups");
		const swapped = {
			...solver,
			complete: false,
			solution: [
				{ ...first, words: [...first.words.slice(1), second.words[0]] },
				{ ...second, words: [...second.words.slice(1), first.words[0]] },
				...rest,
			],
		};
		const { batch } = await run({ solver: [{ output: swapped }] });
		expect(batch.lines[0]?.ok).toBe(false);
		expect(batch.lines[0]?.rejectionReasons.join()).toContain(
			"[group-not-found] yellow",
		);
	});

	it("is never accepted without the judge's verdict", async () => {
		const { batch } = await run({ judge: [{ output: { nothing: true } }] });
		expect(batch.lines[0]).toMatchObject({ ok: false, score: null });
	});
});

describe("what a kids puzzle must not repeat", () => {
	const asKids = async (dirs: TempDirs, id: number, puzzle: Partial<Puzzle>) =>
		seedPuzzle(dirs.puzzlesDir, id, {
			puzzle: { ...puzzle, audience: "kids", difficulty: "easy" },
		});

	it("is a category of another kids puzzle, never one of an ordinary puzzle", async () => {
		const { groups } = candidate;
		const ordinary = await run({}, {}, (dirs) =>
			seedPuzzle(dirs.puzzlesDir, 1, { puzzle: { groups } }),
		);
		expect(ordinary.batch.lines[0]?.ok).toBe(true);
		const kids = await run({}, {}, (dirs) => asKids(dirs, 1, { groups }));
		expect(kids.batch.lines[0]?.rejectionReasons.join()).toContain(
			"[category-reused]",
		);
	});

	it("is more than four of their words", async () => {
		const reusing = (count: number) => (dirs: TempDirs) => {
			const old = candidate.groups
				.flatMap(({ words }) => words)
				.slice(0, count);
			const groups = publishedPuzzle(1).groups.map((group, i) => ({
				...group,
				words: group.words.map((word, j) => old[i * 4 + j] ?? word),
			}));
			return asKids(dirs, 1, { groups });
		};
		expect((await run({}, {}, reusing(4))).batch.lines[0]?.ok).toBe(true);
		const five = await run({}, {}, reusing(5));
		expect(five.batch.lines[0]?.rejectionReasons.join()).toContain(
			"5 entries were already used in earlier puzzles, and at most 4 may be",
		);
	});

	it("is an idea turned down for kids; the lists of the two do not mix", async () => {
		const idea = candidate.groups[0]?.category ?? "";
		const reject =
			(audience?: "kids") =>
			({ generationDir }: TempDirs) =>
				addRejectedIdea(generationDir, {
					idea,
					reason: "No.",
					...(audience ? { audience } : {}),
				});
		expect((await run({}, {}, reject())).batch.lines[0]?.ok).toBe(true);
		const { batch } = await run({}, {}, reject("kids"));
		expect(batch.lines[0]?.rejectionReasons.join()).toContain(
			"[idea-rejected]",
		);
	});

	it("does not count for an ordinary puzzle", async () => {
		const dirs = await createTempDirs();
		await asKids(dirs, 1, { groups: candidate.groups, date: DAY.on });
		const provider = createFixtureProvider("text");
		const batch = await runBatch(testDeps(provider, testConfig(dirs)), {
			count: 1,
			dryRun: true,
			days: DAY,
		});
		expect(batch.lines[0]).toMatchObject({ ok: true, date: DAY.on });
		expect(provider.callsFor("architect")[0]?.messages[0]?.content).toContain(
			"- (none yet)",
		);
	});
});

describe("the day of a kids puzzle", () => {
	it("is its own: the ordinary puzzles of the day do not take it", () => {
		const day = { on: "2026-12-26" };
		const easy = { ...publishedPuzzle(1), difficulty: "easy", date: day.on };
		const kids = { ...easy, id: 2, audience: "kids" };
		expect(pickDate(day, "kids", [easy as Puzzle])).toBe(day.on);
		expect(pickDate(day, "easy", [kids as Puzzle])).toBe(day.on);
		expect(pickDate(day, "kids", [kids as Puzzle])).toBeNull();
	});

	it("says from which worlds its groups start, different ones on days in a row", async () => {
		const dirs = await createTempDirs();
		const config = kidsConfig(dirs);
		const { worlds } = config.audiences.kids;
		for (const list of worlds) {
			expect(list.length % 2).toBe(1);
			expect(new Set(list).size).toBe(list.length);
		}
		const days = Array.from({ length: 15 }, (_, i) =>
			startingWorlds(config, `2026-12-${String(i + 1).padStart(2, "0")}`),
		).flat();
		expect(new Set(days).size).toBe(15 * worlds.length);
		expect(startingWorlds(testConfig(dirs), DAY.on)).toEqual([]);
		const { provider } = await run({});
		const task = provider.callsFor("architect")[0]?.messages[0]?.content;
		for (const world of startingWorlds(config, DAY.on))
			expect(task).toContain(`- ${world}`);
	});
});

describe("write-clues", () => {
	it("uses the kids prompt for a kids puzzle, and the usual one for the others", async () => {
		const dirs = await createTempDirs();
		await seedPuzzle(dirs.puzzlesDir, 1);
		await seedPuzzle(dirs.puzzlesDir, 2, { puzzle: { audience: "kids" } });
		const provider = createMockProvider();
		await backfillClues(testDeps(provider, testConfig(dirs)), {
			ids: [],
			dryRun: true,
		});
		const systems = provider.callsFor("clues").map(({ system }) => system);
		expect(systems).toEqual([
			loadPrompts(testConfig(dirs)).clues.text,
			loadPrompts(kidsConfig(dirs)).clues.text,
		]);
	});
});
