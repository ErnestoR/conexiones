import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { writeCluesToFile } from "../src/persistence/puzzles.js";
import { backfillClues } from "../src/pipeline/backfillClues.js";
import { generatePuzzle } from "../src/pipeline/generatePuzzle.js";
import { runBatch } from "../src/pipeline/runBatch.js";
import type { ClueRunLog } from "../src/pipeline/types.js";
import { writeClues } from "../src/pipeline/writeClues.js";
import {
	fixtureVariant,
	SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT,
} from "../src/provider/fixtures.js";
import { createMockProvider, type MockResponse } from "../src/provider/mock.js";
import { ProviderRequestError } from "../src/provider/types.js";
import { type Puzzle, PuzzleSchema } from "../src/schema/puzzle.js";
import {
	anyDay,
	createTempDirs,
	publishedPuzzle,
	sampleClues,
	seedPuzzle,
	snapshot,
	type TempDirs,
	testConfig,
	testDeps,
} from "./helpers.js";

const reply = (
	overrides: Parameters<typeof sampleClues>[0] = {},
): MockResponse => ({
	output: { clues: sampleClues(overrides) },
});

function provider(...clues: MockResponse[]) {
	return createMockProvider({
		architect: [(_, call) => ({ output: fixtureVariant(call).candidate })],
		solver: [(_, call) => ({ output: fixtureVariant(call).solver })],
		clues,
		repeatLast: true,
	});
}

const run = (dirs: TempDirs, mock: ReturnType<typeof provider>) =>
	generatePuzzle(testDeps(mock, testConfig(dirs)), {
		id: 1,
		plan: anyDay,
		output: null,
		runId: "run",
	});

/** A puzzle file as it looked before clues, tab-indented like the published ones. */
async function seedOld(dirs: TempDirs, id: number): Promise<string> {
	await seedPuzzle(dirs.puzzlesDir, id);
	const file = path.join(
		dirs.puzzlesDir,
		`${String(id).padStart(3, "0")}.json`,
	);
	const data = JSON.parse(await readFile(file, "utf8")) as unknown;
	await writeFile(file, `${JSON.stringify(data, null, "\t")}\n`);
	return file;
}

const cluesIn = (text: string) =>
	PuzzleSchema.parse(JSON.parse(text)).groups.map((group) => group.clue);

describe("the clues of a generated puzzle", () => {
	it("are written once the puzzle is accepted, and the solver never sees one", async () => {
		const mock = provider(reply());
		const result = await run(await createTempDirs(), mock);
		if (!result.ok) throw new Error("not accepted");
		expect(result.puzzle.groups.map((group) => group.clue)).toEqual(
			sampleClues().map(({ clue }) => clue),
		);
		expect(Object.keys(result.puzzle.groups[0] ?? {})).toEqual([
			"difficulty",
			"category",
			"clue",
			"mechanic",
			"words",
			"explanation",
		]);
		expect(mock.calls.map((call) => call.role)).toEqual([
			"architect",
			"solver",
			"clues",
		]);
		const solver = JSON.stringify(mock.callsFor("solver"));
		for (const { clue } of sampleClues()) expect(solver).not.toContain(clue);
		expect(solver).not.toContain("clue");
		expect(result.meta.clues.rounds).toHaveLength(1);
		// Architect, solver and clue writer, 1000 tokens each.
		expect(result.meta.summary.usage.inputTokens).toBe(3000);
	});

	it("are asked for again, with the reason, when they break a rule; the good ones stay", async () => {
		const mock = provider(
			reply({
				green: "Se practican con una pelota.",
				purple: "Se rompen, como el hielo.",
			}),
			reply({
				yellow: "Otra más.",
				green: "Once contra once.",
				purple: "Crac.",
			}),
		);
		const result = await run(await createTempDirs(), mock);
		if (!result.ok) throw new Error("not accepted");
		expect(result.puzzle.groups.map((group) => group.clue)).toEqual([
			"Míralas con calma, yellow.",
			"Once contra once.",
			"Míralas con calma, blue.",
			"Crac.",
		]);
		const [task, answer, feedback] = mock.callsFor("clues")[1]?.messages ?? [];
		expect(task?.content).toContain("Write the clue of each of these groups");
		expect(answer?.role).toBe("assistant");
		expect(feedback?.content).toContain(
			'green: the clue "Se practican con una pelota." says "pelota", which gives away the category "Deportes de equipo con pelota"',
		);
		expect(feedback?.content).toContain('says "hielo"');
		expect(feedback?.content).toContain("new clues for green, purple only");
		expect(
			result.meta.clues.rounds.map(({ rejected }) => rejected.length),
		).toEqual([2, 0]);
	});

	it("fail the puzzle when the writer cannot follow the rules, so no file lacks them", async () => {
		const dirs = await createTempDirs();
		const mock = provider(reply({ blue: "Todas tienen teclas." }));
		const batch = await runBatch(testDeps(mock, testConfig(dirs)), {
			count: 1,
			dryRun: false,
		});
		expect(batch.totals).toMatchObject({ accepted: 0, failed: 1 });
		const [result] = batch.results;
		if (!result || result.ok) throw new Error("accepted");
		expect(result.failure.reason).toBe("clues-not-written");
		expect(result.failure.rejectionReasons.at(-1)).toContain('says "teclas"');
		expect(mock.callsFor("clues")).toHaveLength(3);
		expect(await readdir(dirs.root)).not.toContain("puzzles");
	});
});

describe("writeClues", () => {
	it("tells the writer the names on a pictogram puzzle, and rejects them in a clue", async () => {
		const { labels = [], ...rest } = SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT;
		const puzzle: Puzzle = {
			...rest,
			id: 8,
			difficulty: "medium",
			tiles: "pictogram",
			theme: "navidad",
			labels: Object.fromEntries(
				labels.map(({ glyph, label }) => [glyph, label]),
			),
		};
		const mock = provider(
			reply({ yellow: "Como un plátano maduro." }),
			reply({ yellow: "Van al mandado." }),
		);
		const deps = testDeps(mock, testConfig(await createTempDirs()));
		const result = await writeClues(
			deps,
			puzzle,
			[{ difficulty: "yellow" }],
			"Navidad",
		);
		if (!result.ok) throw new Error("not written");
		expect([...result.clues]).toEqual([["yellow", "Van al mandado."]]);
		const task = mock.callsFor("clues")[0]?.messages[0]?.content;
		expect(task).toContain("🍌 plátano");
		expect(task).toContain("Navidad");
	});
});

describe("backfillClues", () => {
	const deps = (dirs: TempDirs, mock: ReturnType<typeof provider>) =>
		testDeps(mock, testConfig(dirs));

	it("adds the missing clues and leaves every other character as it was", async () => {
		const dirs = await createTempDirs();
		const file = await seedOld(dirs, 1);
		await seedOld(dirs, 901);
		const before = await snapshot(dirs.puzzlesDir);
		const { log } = await backfillClues(deps(dirs, provider(reply())), {
			ids: [],
			dryRun: false,
		});
		const after = await readFile(file, "utf8");
		expect(cluesIn(after)).toEqual(sampleClues().map(({ clue }) => clue));
		expect(
			after
				.split("\n")
				.filter((line) => !line.startsWith('\t\t\t"clue": '))
				.join("\n"),
		).toBe(before["001.json"]);
		expect((await snapshot(dirs.puzzlesDir))["901.json"]).toBe(
			before["901.json"],
		);
		expect(log.totals).toMatchObject({ written: 4, failed: 0 });
	});

	it("writes nothing and calls nobody the second time", async () => {
		const dirs = await createTempDirs();
		await seedOld(dirs, 1);
		const mock = provider(reply());
		await backfillClues(deps(dirs, mock), { ids: [], dryRun: false });
		const once = await snapshot(dirs.root);
		const again = await backfillClues(deps(dirs, mock), {
			ids: [],
			dryRun: false,
		});
		expect(await snapshot(dirs.root)).toEqual(once);
		expect(again.logPath).toBeNull();
		expect(mock.calls).toHaveLength(1);
	});

	it("asks only for the groups without a clue", async () => {
		const dirs = await createTempDirs();
		const file = await seedOld(dirs, 1);
		await writeCluesToFile(
			file,
			await readFile(file, "utf8"),
			new Map([
				["yellow", "De antes."],
				["blue", "También de antes."],
			]),
		);
		const mock = provider(reply());
		await backfillClues(deps(dirs, mock), { ids: [1], dryRun: false });
		expect(cluesIn(await readFile(file, "utf8"))).toEqual([
			"De antes.",
			"Míralas con calma, green.",
			"También de antes.",
			"Míralas con calma, purple.",
		]);
		const task = mock.calls[0]?.messages[0]?.content ?? "";
		expect(task).toMatch(/groups:\n- green\n- purple\n\n/);
		expect(task).toContain("- yellow: De antes.");
	});

	it("writes one clue again with the editor's feedback, never the same one", async () => {
		const dirs = await createTempDirs();
		const file = await seedOld(dirs, 1);
		await backfillClues(deps(dirs, provider(reply())), {
			ids: [],
			dryRun: false,
		});
		const mock = provider(reply(), reply({ blue: "Suenan al apretar." }));
		const { logPath } = await backfillClues(deps(dirs, mock), {
			ids: [1],
			rewrite: { difficulty: "blue", feedback: "It is too vague." },
			dryRun: false,
		});
		expect(cluesIn(await readFile(file, "utf8"))).toEqual([
			"Míralas con calma, yellow.",
			"Míralas con calma, green.",
			"Suenan al apretar.",
			"Míralas con calma, purple.",
		]);
		expect(mock.calls[0]?.messages[0]?.content).toContain(
			'turned down its present clue, "Míralas con calma, blue.", and wants a new one that solves this: It is too vague.',
		);
		expect(mock.calls[1]?.messages[2]?.content).toContain(
			"is the one the editor turned down",
		);
		const log = JSON.parse(await readFile(logPath ?? "", "utf8")) as ClueRunLog;
		expect(log.feedback?.feedback).toBe("It is too vague.");
	});

	it("leaves the file alone when a clue stays bad, and goes on with the next puzzle", async () => {
		const dirs = await createTempDirs();
		await seedOld(dirs, 1);
		await seedOld(dirs, 2);
		const before = await snapshot(dirs.puzzlesDir);
		const bad = reply({ yellow: "Un violín." });
		const { log } = await backfillClues(
			deps(dirs, provider(bad, bad, bad, reply())),
			{ ids: [], dryRun: false },
		);
		const after = await snapshot(dirs.puzzlesDir);
		expect(after["001.json"]).toBe(before["001.json"]);
		expect(cluesIn(after["002.json"] ?? "")).not.toContain(undefined);
		expect(log.totals).toMatchObject({ written: 4, failed: 4 });
	});

	it("stops at once when the provider cannot work, keeping what is done", async () => {
		const dirs = await createTempDirs();
		for (const id of [1, 2, 3]) await seedOld(dirs, id);
		const mock = provider(reply(), {
			throws: new ProviderRequestError("signed out", { retryable: false }),
		});
		const { log } = await backfillClues(deps(dirs, mock), {
			ids: [],
			dryRun: false,
		});
		expect(log.results.map(({ id, ok }) => [id, ok])).toEqual([
			[1, true],
			[2, false],
		]);
		expect(mock.calls).toHaveLength(2);
	});

	it("does not write over a file that changed during the call", async () => {
		const dirs = await createTempDirs();
		const file = await seedOld(dirs, 1);
		const read = await readFile(file, "utf8");
		const edited = read.replace(publishedPuzzle(1).words[0] ?? "", "Editada");
		await writeFile(file, edited);
		await expect(
			writeCluesToFile(file, read, new Map([["yellow", "Tarde."]])),
		).rejects.toThrow("changed meanwhile");
		expect(await readFile(file, "utf8")).toBe(edited);
		expect(await readdir(dirs.puzzlesDir)).toEqual(["001.json"]);
	});

	it("refuses a puzzle that does not exist, and a dry run writes nothing", async () => {
		const dirs = await createTempDirs();
		await seedOld(dirs, 1);
		const before = await snapshot(dirs.root);
		const mock = provider(reply());
		await expect(
			backfillClues(deps(dirs, mock), { ids: [7], dryRun: false }),
		).rejects.toThrow("no puzzle 007");
		await backfillClues(deps(dirs, mock), { ids: [], dryRun: true });
		expect(await snapshot(dirs.root)).toEqual(before);
	});
});
