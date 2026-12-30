import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { monthFile } from "~/data/schema";
import { pictogramPuzzle, testPuzzle } from "~/game/fixtures";
import { puzzleData, readPuzzles } from "./puzzle-plugin";

let folder = "";
beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "conexiones-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

/** What the app gets of a folder that has only this puzzle. */
async function built(puzzle: object) {
	await writeFile(join(folder, "001.json"), JSON.stringify(puzzle));
	return readPuzzles(folder)[0];
}

describe("the build", () => {
	it("gives the game a puzzle without the editor's notes", async () => {
		const { language: _, validation: __, ...puzzle } = testPuzzle;
		expect(await built(testPuzzle)).toEqual({
			...puzzle,
			groups: puzzle.groups.map(({ mechanic: _, ...group }) => group),
			misdirections: puzzle.misdirections.map(({ words }) => ({ words })),
		});
	});

	it("gives it nothing that the schema does not name", async () => {
		const noted = { ...testPuzzle, draft: "para el editor" };
		expect(await built(noted)).not.toHaveProperty("draft");
	});

	it("says that a puzzle without `tiles` has words", async () => {
		const { tiles: _, ...file } = testPuzzle;
		expect(await built(file)).toMatchObject({ id: 1, tiles: "text" });
	});

	it.each([
		["a group without a clue", { groups: [{}, {}, {}, {}] }, "no clue"],
		["a word twice", { words: Array(16).fill("Rojo") }, "more than once"],
		["another puzzle's number", { id: 2 }, "does not match file name"],
	])("stops at %s", async (_, broken, message) => {
		await expect(built({ ...testPuzzle, ...broken })).rejects.toThrow(
			new RegExp(`puzzles/001.json: .*${message}`),
		);
	});

	it("stops at a file that is no JSON, and names it", async () => {
		await writeFile(join(folder, "001.json"), "{");
		expect(() => readPuzzles(folder)).toThrow(/puzzles\/001.json: SyntaxError/);
	});
});

describe("what the app gets", () => {
	const puzzles = [
		{ ...testPuzzle, id: 1, date: "2026-12-31" },
		{ ...pictogramPuzzle, id: 2, date: "2026-12-31" },
		{ ...testPuzzle, id: 3, date: "2026-12-31", audience: "kids" as const },
		{ ...testPuzzle, id: 4, date: "2027-01-01", theme: "navidad" as const },
	];
	const data = puzzleData(puzzles);

	it("has a file for each month and section, where each puzzle is looked for", () => {
		expect([...data.keys()]).toEqual([
			"index",
			"puzzles-2026-12",
			"kids-2026-12",
			"puzzles-2027-01",
		]);
		for (const puzzle of puzzles)
			expect(data.get(monthFile(puzzle))).toContain(puzzle);
	});

	it("tells of a puzzle in the index its day and its kind, and nothing of what is in it", () => {
		const { difficulty, tiles } = testPuzzle;
		expect(data.get("index")).toHaveLength(4);
		expect(data.get("index")?.[3]).toEqual({
			id: 4,
			date: "2027-01-01",
			difficulty,
			tiles,
			theme: "navidad",
		});
		const text = JSON.stringify(data.get("index"));
		for (const { words, groups } of puzzles)
			for (const secret of [
				...words,
				...groups.flatMap(({ category, clue }) => [category, clue]),
			])
				expect(text).not.toContain(secret);
	});
});
