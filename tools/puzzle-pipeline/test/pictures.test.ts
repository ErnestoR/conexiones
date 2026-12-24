import { writeFileSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { type Commission, resolveCommission } from "../src/commission.js";
import type { Days } from "../src/days.js";
import { THEMES } from "../src/game.js";
import { MAX_CLASHES } from "../src/pipeline/generatePuzzle.js";
import { runBatch } from "../src/pipeline/runBatch.js";
import {
	fixtureVariant,
	SAMPLE_JUDGE_OUTPUT_APPROVE,
} from "../src/provider/fixtures.js";
import {
	createMockProvider,
	type MockProvider,
	type MockResponse,
} from "../src/provider/mock.js";
import type { ProviderRole } from "../src/provider/types.js";
import { type ArchitectOutput, labelMap } from "../src/schema/puzzle.js";
import type { SolverOutput } from "../src/schema/solver.js";
import {
	createTempDirs,
	pick,
	sampleClues,
	solverGroup,
	solverReport,
	type TempDirs,
	testConfig,
	testDeps,
} from "./helpers.js";

interface Fixture {
	candidate: ArchitectOutput;
	solver: SolverOutput;
}

/** Sixteen pictures that no other `fresh` has, with categories of their own. */
const fresh = (n: number): Fixture => fixtureVariant(n, "pictogram");

/** The same sixteen pictures in other groups, under other categories. */
function regrouped({ candidate }: Fixture, name: string): Fixture {
	const groups = candidate.groups.map((group, i) => ({
		...group,
		category: `${group.category} ${name}`,
		words: [
			...group.words.slice(0, 3),
			pick(pick(candidate.groups, (i + 1) % 4).words, 3),
		],
	}));
	return {
		candidate: { ...candidate, groups },
		solver: solverReport(
			groups.map(({ words, difficulty }) =>
				solverGroup(words, { estimatedDifficulty: difficulty }),
			),
		),
	};
}

/** The text of a puzzle file made of these pictures; without a date when it is null. */
function fileText(
	{ candidate }: Fixture,
	id: number,
	date: string | null,
	theme?: string,
): string {
	return JSON.stringify({
		...candidate,
		id,
		tiles: "pictogram",
		...(theme ? { theme } : {}),
		...(date ? { date } : {}),
		labels: labelMap(candidate.labels ?? []),
	});
}

const NAVIDAD = resolveCommission({ theme: "navidad" }, THEMES);
const PICTURES = "Pictograms already used in other puzzles of the same month";
const OLD = fresh(1);
const AGAIN = regrouped(OLD, "bis");

let dirs: TempDirs;
beforeEach(async () => {
	dirs = await createTempDirs();
	await mkdir(dirs.puzzlesDir, { recursive: true });
});

const fileOf = (id: number) =>
	path.join(dirs.puzzlesDir, `${String(id).padStart(3, "0")}.json`);

/** One pictogram batch whose architect gives these answers in turn; a solver call past the ones `solved` fails the test. */
async function generate(
	days: Days,
	architect: (Fixture | MockResponse)[],
	{
		count = 1,
		commission = null as Commission | null,
		solved = [] as Fixture[],
		clues = undefined as MockResponse[] | undefined,
		maxAttempts = undefined as number | undefined,
	} = {},
) {
	const provider = createMockProvider({
		architect: architect.map((answer) =>
			"candidate" in answer ? { output: answer.candidate } : answer,
		),
		solver: solved.map(({ solver }) => ({ output: solver })),
		judge: solved.map(() => ({ output: SAMPLE_JUDGE_OUTPUT_APPROVE })),
		...(clues ? { clues } : {}),
	});
	const config = testConfig(dirs, (raw) => {
		(raw.output as { tiles: string }).tiles = "pictogram";
		raw.maxAttempts = maxAttempts ?? (architect.length > count ? 2 : 1);
	});
	const batch = await runBatch(testDeps(provider, { ...config, commission }), {
		count,
		dryRun: false,
		days,
	});
	return { batch, provider };
}

/** What the nth call of a role was told last. */
const told = (provider: MockProvider, role: ProviderRole, call = 0) =>
	provider.callsFor(role)[call]?.messages.at(-1)?.content ?? "";

/** The line of used pictures in the architect's nth task. */
function usedPictures(provider: MockProvider, call = 0): string {
	const task = provider.callsFor("architect")[call]?.messages[0]?.content ?? "";
	return task.slice(task.indexOf(PICTURES)).split("\n")[1] ?? "";
}

describe("pictures of earlier pictogram puzzles", () => {
	it("stay out of an ordinary puzzle of the same month, before the solver is paid", async () => {
		await writeFile(fileOf(1), fileText(OLD, 1, "2027-01-20"));
		const { batch, provider } = await generate({ from: "2027-01-15" }, [AGAIN]);
		expect(batch.lines[0]?.ok).toBe(false);
		expect(batch.lines[0]?.rejectionReasons.join()).toContain(
			"[words-reused] 16 entries",
		);
		expect(provider.callsFor("solver")).toHaveLength(0);
		for (const glyph of OLD.candidate.words)
			expect(usedPictures(provider)).toContain(glyph);
		expect(told(provider, "architect")).toContain("more than 2 of them");
	});

	it.each([
		["the month before", "2026-12-15"],
		["the next month", "2027-02-15"],
		["the same month of another year", "2028-01-15"],
		["no month", null],
	])("come back when the earlier puzzle is in %s", async (_, date) => {
		await writeFile(fileOf(1), fileText(OLD, 1, date));
		const { batch, provider } = await generate(
			{ from: "2027-01-15" },
			[AGAIN],
			{ solved: [AGAIN] },
		);
		expect(batch.lines[0]).toMatchObject({ ok: true, date: "2027-01-15" });
		expect(usedPictures(provider)).toBe("(none yet)");
		// The categories are still told, whatever the month.
		expect(told(provider, "architect")).toContain("- Frutas 2\n");
	});

	it("do not bring their categories back in another month", async () => {
		await writeFile(fileOf(1), fileText(OLD, 1, "2026-12-15"));
		const other = structuredClone(fresh(2));
		pick(other.candidate.groups, 0).category = "FRUTAS 2";
		const { batch, provider } = await generate({ from: "2027-01-15" }, [other]);
		expect(batch.lines[0]?.rejectionReasons).toEqual([
			expect.stringContaining("[category-reused]"),
		]);
		expect(provider.callsFor("solver")).toHaveLength(0);
	});

	it("may come back in a themed puzzle of the month, which is told to prefer others", async () => {
		await writeFile(fileOf(1), fileText(OLD, 1, "2026-12-15"));
		const { batch, provider } = await generate({ on: "2026-12-25" }, [AGAIN], {
			commission: NAVIDAD,
			solved: [AGAIN],
		});
		expect(batch.lines[0]).toMatchObject({ ok: true, date: "2026-12-25" });
		for (const glyph of OLD.candidate.words)
			expect(usedPictures(provider)).toContain(glyph);
		expect(told(provider, "architect")).toContain(
			`${PICTURES}, with their names (prefer others;`,
		);
	});

	it("of a themed puzzle stay out of the month's ordinary ones, one-off subjects included", async () => {
		await writeFile(fileOf(1), fileText(OLD, 1, "2026-12-25", "navidad"));
		for (const commission of [
			null,
			resolveCommission({ subject: "the sea" }, THEMES),
		]) {
			const { batch } = await generate({ from: "2026-12-26" }, [AGAIN], {
				commission,
			});
			expect(batch.lines[0]?.rejectionReasons.join()).toContain(
				"[words-reused]",
			);
		}
	});

	it("are free again once a run crosses into another month", async () => {
		const third = regrouped(AGAIN, "ter");
		const { batch, provider } = await generate(
			{ from: "2027-01-31" },
			[OLD, AGAIN, third],
			{ count: 3, solved: [OLD, AGAIN] },
		);
		expect(batch.lines.map(({ date }) => date)).toEqual([
			"2027-01-31",
			"2027-02-01",
			null,
		]);
		expect(usedPictures(provider, 1)).toBe("(none yet)");
		// February has them by then.
		expect(usedPictures(provider, 2)).toContain(pick(OLD.candidate.words, 0));
		expect(batch.lines[2]?.rejectionReasons.join()).toContain("[words-reused]");
	});

	it("are read from whatever is in the folder without crashing", async () => {
		await writeFile(fileOf(1), "not JSON");
		await writeFile(fileOf(2), fileText(fresh(2), 2, "someday"));
		await writeFile(fileOf(3), JSON.stringify({ id: 3, date: 20270115 }));
		const { labels, ...unnamed } = JSON.parse(
			fileText(OLD, 4, "2027-01-15"),
		) as Record<string, unknown>;
		expect(labels).toBeDefined();
		await writeFile(fileOf(4), JSON.stringify(unnamed));
		const { batch, provider } = await generate(
			{ from: "2027-01-15" },
			[fresh(3)],
			{ solved: [fresh(3)] },
		);
		expect(batch.lines[0]).toMatchObject({ ok: true, date: "2027-01-16" });
		expect(usedPictures(provider).split(", ")).toHaveLength(16);
	});
});

describe("two runs at once", () => {
	/** An architect's answer during which another run saves a puzzle. */
	const meanwhile =
		(id: number, text: string, answer: Fixture): MockResponse =>
		() => {
			writeFileSync(fileOf(id), text);
			return { output: answer.candidate };
		};

	it("moves to the next free day, and holds the puzzle to the month it lands in", async () => {
		await writeFile(fileOf(1), fileText(OLD, 1, "2027-02-10"));
		// Fine for January 31, until another run takes that day.
		const { batch, provider } = await generate(
			{ from: "2027-01-31" },
			[meanwhile(2, fileText(fresh(2), 2, "2027-01-31"), AGAIN), fresh(3)],
			{ solved: [fresh(3)] },
		);
		expect(batch.lines[0]).toMatchObject({
			ok: true,
			attempts: 2,
			date: "2027-02-01",
		});
		expect(usedPictures(provider, 0)).toBe("(none yet)");
		expect(usedPictures(provider, 1)).toContain(pick(OLD.candidate.words, 0));
		expect(told(provider, "architect", 1)).toContain("[words-reused]");
	});

	it("checks once more right before saving, and counts what that attempt cost", async () => {
		const clues = { output: { clues: sampleClues() } };
		const { batch } = await generate(
			{ from: "2027-01-15" },
			[AGAIN, fresh(3)],
			{
				solved: [AGAIN, fresh(3)],
				clues: [
					() => {
						writeFileSync(fileOf(1), fileText(OLD, 1, "2027-01-20"));
						return clues;
					},
					clues,
				],
			},
		);
		expect(batch.lines[0]).toMatchObject({
			ok: true,
			attempts: 2,
			date: "2027-01-15",
		});
		const [result] = batch.results;
		if (!result?.ok) throw new Error("expected a puzzle");
		expect(result.meta.attempts.map(({ decision }) => decision)).toEqual([
			"rejected-structural",
			"accepted",
		]);
		// Two architects, two solvers and two sets of clues, at 1,000 tokens each.
		expect(result.meta.summary.usage.inputTokens).toBe(6000);
	});

	it("costs no attempt when another run's puzzle clashes, before the solver or after the clues", async () => {
		const clues = { output: { clues: sampleClues() } };
		const { batch, provider } = await generate(
			{ from: "2027-01-15" },
			[meanwhile(1, fileText(OLD, 1, "2027-01-20"), AGAIN), fresh(4), fresh(3)],
			{
				maxAttempts: 1,
				solved: [fresh(4), fresh(3)],
				clues: [
					() => {
						writeFileSync(
							fileOf(2),
							fileText(regrouped(fresh(4), "bis"), 2, "2027-01-21"),
						);
						return clues;
					},
					clues,
				],
			},
		);
		expect(batch.lines[0]).toMatchObject({ ok: true, attempts: 3 });
		expect(told(provider, "architect", 2)).toContain("[words-reused]");
	});

	it("gives up after a few clashes in a row", async () => {
		// Each answer has the pictures of a puzzle that another run just saved.
		const clashing = Array.from({ length: MAX_CLASHES + 2 }, (_, i) =>
			meanwhile(
				i + 1,
				fileText(fresh(i + 1), i + 1, `2027-01-${20 + i}`),
				regrouped(fresh(i + 1), "bis"),
			),
		);
		const { batch, provider } = await generate(
			{ from: "2027-01-15" },
			clashing,
			{ maxAttempts: 1 },
		);
		expect(batch.lines[0]).toMatchObject({
			ok: false,
			attempts: MAX_CLASHES + 1,
		});
		expect(provider.callsFor("solver")).toHaveLength(0);
	});

	it("counts an attempt that repeats what it was told about", async () => {
		await writeFile(fileOf(1), fileText(OLD, 1, "2027-01-20"));
		const { batch } = await generate(
			{ from: "2027-01-15" },
			[AGAIN, fresh(3)],
			{ maxAttempts: 1 },
		);
		expect(batch.lines[0]).toMatchObject({ ok: false, attempts: 1 });
	});

	it.each<[string, Days, string[]]>([
		[
			"different days",
			{ from: "2027-01-15" },
			["2027-01-15", "2027-01-16", "2027-01-17", "2027-01-18"],
		],
		[
			"one puzzle for the one day all of them asked for",
			{ on: "2027-01-15" },
			["2027-01-15"],
		],
	])("gives runs that finish together %s", async (_, days, expected) => {
		const runs = await Promise.all(
			[1, 2, 3, 4].map((n) =>
				generate(days, [fresh(n)], { solved: [fresh(n)] }),
			),
		);
		const dates = runs.map(({ batch }) => batch.lines[0]?.date);
		expect(dates.filter(Boolean).sort()).toEqual(expected);
		expect(await readdir(dirs.puzzlesDir)).toHaveLength(expected.length);
	});

	it("saves nothing when the one day asked for goes while the clues are written", async () => {
		const { batch } = await generate({ on: "2027-01-15" }, [OLD, fresh(3)], {
			solved: [OLD],
			clues: [
				() => {
					writeFileSync(fileOf(1), fileText(fresh(2), 1, "2027-01-15"));
					return { output: { clues: sampleClues() } };
				},
			],
		});
		expect(batch.lines[0]).toMatchObject({ ok: false, attempts: 1 });
		expect(batch.lines[0]?.rejectionReasons.join()).toContain("[day-taken]");
		expect(await readdir(dirs.puzzlesDir)).toEqual(["001.json"]);
	});

	it("stops before the solver when the one day asked for was taken", async () => {
		const { batch, provider } = await generate({ on: "2027-01-15" }, [
			meanwhile(1, fileText(fresh(2), 1, "2027-01-15"), OLD),
			fresh(3),
		]);
		expect(provider.calls.map(({ role }) => role)).toEqual(["architect"]);
		const [result] = batch.results;
		expect(result?.ok === false && result.failure.reason).toBe("day-taken");
		expect(batch.lines[0]?.rejectionReasons).toEqual([
			"attempt 1: [day-taken] Another run filled 2027-01-15 meanwhile.",
		]);
		expect(await readdir(dirs.puzzlesDir)).toEqual(["001.json"]);
	});
});
