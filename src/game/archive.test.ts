import { describe, expect, it } from "vitest";
import { DIFFICULTY_TIERS, TIER_SLUG_VALUES, TIER_SLUGS } from "~/data/schema";
import { filterByTier, randomPuzzle, tierFromSlug } from "./archive";

const puzzles = [
	{ id: 1, difficulty: "hard" },
	{ id: 2, difficulty: "easy" },
	{ id: 3, difficulty: "hard" },
	{ id: 4, difficulty: "medium" },
] as const;

describe("tier slugs", () => {
	it("map every tier to a distinct URL value and back", () => {
		expect(DIFFICULTY_TIERS.map((tier) => TIER_SLUGS[tier])).toEqual([
			...TIER_SLUG_VALUES,
		]);
		for (const tier of DIFFICULTY_TIERS)
			expect(tierFromSlug(TIER_SLUGS[tier])).toBe(tier);
	});

	it("treat a missing or unknown value as no filter", () => {
		expect(tierFromSlug(undefined)).toBeNull();
		expect(tierFromSlug("")).toBeNull();
		expect(tierFromSlug("brutal")).toBeNull();
		expect(tierFromSlug("Fácil")).toBeNull();
	});
});

describe("filterByTier", () => {
	it("keeps every puzzle without a tier and one tier's puzzles with it", () => {
		expect(filterByTier(puzzles, null)).toBe(puzzles);
		expect(filterByTier(puzzles, "hard").map((p) => p.id)).toEqual([1, 3]);
		expect(filterByTier(puzzles, "easy").map((p) => p.id)).toEqual([2]);
		expect(filterByTier([puzzles[0]], "medium")).toEqual([]);
	});
});

describe("randomPuzzle", () => {
	const played = new Set([1, 2]);
	const unplayed = (p: { id: number }) => !played.has(p.id);

	it("prefers an unplayed puzzle from the pool", () => {
		const pool = filterByTier(puzzles, "hard");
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
