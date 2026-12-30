import { describe, expect, it } from "vitest";
import { type Script, weigh } from "./first-board";

/** The first board in December 2026: the code and two full months. */
const now = {
	index: 43,
	vendor: 115,
	"puzzles-2026-12": 86,
	"puzzles-2027-01": 86,
};
const scripts = (kilobytes: Record<string, number>): Script[] =>
	Object.entries(kilobytes).map(([name, kb]) => ({
		name: `${name}-hash.js`,
		bytes: kb * 1000,
	}));
const issues = (more: Record<string, number>) =>
	weigh(scripts({ ...now, ...more })).issues;

describe("the limit of the first board", () => {
	it("has room for two more months of puzzles, and says so", () => {
		expect(weigh(scripts(now))).toEqual({
			summary:
				"the first board needs 330 KB of JavaScript, of at most 520: 158 of code and 172 of puzzles. Full months that still fit: 2",
			issues: [],
		});
		const spring = { "puzzles-2027-02": 86, "puzzles-2027-03": 86 };
		expect(issues(spring)).toEqual([]);
		expect(issues({ ...spring, "puzzles-2027-04": 86 })).toEqual([
			expect.stringContaining("load only the months that it shows"),
		]);
	});

	it("does not leave that room to anything else", () => {
		// All of zod, instead of the small one.
		expect(issues({ vendor: 115 + 19 })).toEqual([
			expect.stringContaining("zod/mini"),
		]);
		// The editor's notes.
		expect(issues({ "puzzles-2027-01": 86 + 65 })).toEqual([
			expect.stringMatching(/^puzzles-2027-01-hash.js is 151 KB.*playerSchema/),
		]);
	});
});
