import { describe, expect, it } from "vitest";
import { ARCHIVE_FILTERS } from "~/data/schema";
import {
	archiveFilter,
	archiveSearch,
	filterPuzzles,
	randomPuzzle,
} from "./archive";

const puzzles = [
	{ id: 1, difficulty: "hard", tiles: "text" },
	{ id: 2, difficulty: "easy", tiles: "text" },
	{ id: 3, difficulty: "hard", tiles: "text" },
	{ id: 4, difficulty: "medium", tiles: "text" },
	{ id: 5, difficulty: "medium", tiles: "pictogram" },
] as const;

describe("the archive URL", () => {
	// Shared links carry these values: changing one breaks them.
	it("names each filter with a fixed value", () => {
		expect(archiveSearch(null)).toEqual({});
		expect(archiveSearch("easy")).toEqual({ dificultad: "facil" });
		expect(archiveSearch("medium")).toEqual({ dificultad: "media" });
		expect(archiveSearch("hard")).toEqual({ dificultad: "dificil" });
		expect(archiveSearch("pictogram")).toEqual({ dificultad: "pictogramas" });
	});

	it("reads back the filter it names", () => {
		for (const filter of [null, ...ARCHIVE_FILTERS])
			expect(archiveFilter(archiveSearch(filter))).toBe(filter);
	});

	it("treats a missing or unknown value as no filter", () => {
		expect(archiveFilter({})).toBeNull();
		for (const dificultad of [
			"",
			"brutal",
			"Fácil",
			"pictogram",
			"Pictogramas",
			1,
			null,
			["facil", "pictogramas"],
		])
			expect(archiveFilter({ dificultad })).toBeNull();
	});
});

describe("filterPuzzles", () => {
	const ids = (filter: Parameters<typeof filterPuzzles>[1]) =>
		filterPuzzles(puzzles, filter).map((p) => p.id);

	it("keeps every puzzle without a filter and one tier's puzzles under it", () => {
		expect(filterPuzzles(puzzles, null)).toBe(puzzles);
		expect(ids("hard")).toEqual([1, 3]);
		expect(ids("easy")).toEqual([2]);
		expect(filterPuzzles([puzzles[0]], "medium")).toEqual([]);
	});

	it("lists a pictogram puzzle under its own filter and under its tier", () => {
		expect(ids("pictogram")).toEqual([5]);
		expect(ids("medium")).toEqual([4, 5]);
		expect(filterPuzzles(puzzles.slice(0, 4), "pictogram")).toEqual([]);
	});
});

describe("randomPuzzle", () => {
	const played = new Set([1, 2]);
	const unplayed = (p: { id: number }) => !played.has(p.id);

	it("prefers an unplayed puzzle from the pool", () => {
		const pool = filterPuzzles(puzzles, "hard");
		expect(randomPuzzle(pool, unplayed, () => 0)?.id).toBe(3);
		expect(randomPuzzle(pool, unplayed, () => 0.99)?.id).toBe(3);
	});

	it("falls back to any puzzle of the pool once all are played", () => {
		const pool = [puzzles[0], puzzles[1]];
		expect(randomPuzzle(pool, unplayed, () => 0)?.id).toBe(1);
		expect(randomPuzzle(pool, unplayed, () => 0.6)?.id).toBe(2);
	});

	it("returns nothing for an empty pool", () => {
		expect(randomPuzzle([], unplayed)).toBeUndefined();
	});
});
