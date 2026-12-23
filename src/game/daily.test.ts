import { describe, expect, it } from "vitest";
import { dailyPuzzleIndex, dayNumber, FIRST_DAY } from "./daily";

const local = (y: number, m: number, d: number, h = 12) =>
	new Date(y, m - 1, d, h);

describe("dayNumber", () => {
	it("is 0 on the first day and counts local calendar days", () => {
		expect(
			dayNumber(local(FIRST_DAY.year, FIRST_DAY.month, FIRST_DAY.day, 0)),
		).toBe(0);
		expect(
			dayNumber(local(FIRST_DAY.year, FIRST_DAY.month, FIRST_DAY.day, 23)),
		).toBe(0);
		expect(
			dayNumber(local(FIRST_DAY.year, FIRST_DAY.month, FIRST_DAY.day + 1, 0)),
		).toBe(1);
		expect(dayNumber(local(2027, 1, 1))).toBe(9);
	});
});

describe("dailyPuzzleIndex", () => {
	it("cycles through the list and never goes negative", () => {
		const first = local(FIRST_DAY.year, FIRST_DAY.month, FIRST_DAY.day);
		expect(dailyPuzzleIndex(24, first)).toBe(0);
		expect(dailyPuzzleIndex(24, local(2027, 1, 15))).toBe(23);
		expect(dailyPuzzleIndex(24, local(2027, 1, 16))).toBe(0);
		expect(dailyPuzzleIndex(24, local(2026, 12, 1))).toBe(2);
		expect(() => dailyPuzzleIndex(0, first)).toThrow();
	});
});
