import { describe, expect, it } from "vitest";
import { type Weights, weigh } from "./first-board";

/** The build of December 2026, with two full months. */
const now: Weights = {
	scripts: 160_000,
	index: 2_000,
	months: {
		"puzzles-2026-12-hash.json": 73_000,
		"puzzles-2027-01-hash.json": 74_000,
		"kids-2026-12-hash.json": 13_000,
	},
	late: [],
};
const issues = (change: Partial<Weights>) =>
	weigh({ ...now, ...change }).issues;

describe("the limit of the first board", () => {
	it("says what a board needs, and how long the index fits", () => {
		expect(weigh(now)).toEqual({
			summary:
				"the first board needs 234 KB at most: 158 of code (limit 170), 74 for its month (100) and 2 of index (25), which has room for 25 more full months",
			issues: [],
		});
	});

	it("does not stop another month of puzzles", () => {
		const months = Object.fromEntries(
			Array.from({ length: 24 }, (_, i) => [`puzzles-${i}.json`, 86_000]),
		);
		const index = 2_000 + 24 * 900;
		expect(issues({ months, index, scripts: 158_000 + index })).toEqual([]);
	});

	it("stops what makes the wait longer, and says what to do", () => {
		// All of zod, instead of the small one; or a month of puzzles in the main script.
		expect(issues({ scripts: 160_000 + 19_000 })).toEqual([
			expect.stringMatching(/zod\/mini.*src\/data\/months\.ts/),
		]);
		// The editor's notes.
		expect(
			issues({ months: { "puzzles-2027-01-hash.json": 74_000 + 65_000 } }),
		).toEqual([
			expect.stringMatching(
				/^puzzles-2027-01-hash.json is 139 KB.*playerSchema/,
			),
		]);
		expect(issues({ index: 26_000, scripts: 184_000 })).toEqual([
			expect.stringContaining("cardOf"),
		]);
	});

	it("stops code that comes after the page", () => {
		expect(issues({ late: ["archivo-hash.js"] })).toEqual([
			expect.stringMatching(/^archivo-hash\.js .*codeSplittingOptions/),
		]);
	});
});
