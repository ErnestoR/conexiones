import { describe, expect, it } from "vitest";
import { SAMPLE_ARCHITECT_OUTPUT } from "../src/provider/fixtures.js";
import {
	createSeededRandom,
	isWellMixed,
	shuffleBoard,
} from "../src/shuffle.js";
import { normalizeEntry } from "../src/validation/normalize.js";

describe("shuffleBoard", () => {
	const groups = SAMPLE_ARCHITECT_OUTPUT.groups;

	it("returns a permutation of all group words", () => {
		const board = shuffleBoard(groups, "seed-1");
		const expected = groups
			.flatMap((group) => group.words)
			.map(normalizeEntry)
			.sort();
		expect(board.map(normalizeEntry).sort()).toEqual(expected);
	});

	it("is deterministic for a seed and differs across seeds", () => {
		expect(shuffleBoard(groups, "seed-1")).toEqual(
			shuffleBoard(groups, "seed-1"),
		);
		expect(shuffleBoard(groups, "seed-1")).not.toEqual(
			shuffleBoard(groups, "seed-2"),
		);
	});

	it("never clusters a group's members", () => {
		const groupOf = new Map<string, number>();
		groups.forEach((group, index) => {
			for (const word of group.words) {
				groupOf.set(normalizeEntry(word), index);
			}
		});
		for (let seed = 0; seed < 50; seed += 1) {
			expect(isWellMixed(shuffleBoard(groups, `seed-${seed}`), groupOf)).toBe(
				true,
			);
		}
		expect(
			isWellMixed(
				groups.flatMap((group) => group.words),
				groupOf,
			),
		).toBe(false);
	});

	it("seeded random stays within [0, 1)", () => {
		const random = createSeededRandom("x");
		for (let i = 0; i < 1000; i += 1) {
			const value = random();
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThan(1);
		}
	});
});
