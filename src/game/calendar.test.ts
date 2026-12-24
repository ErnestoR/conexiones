import { describe, expect, it } from "vitest";
import {
	dayName,
	hasMonth,
	isMonth,
	longDayName,
	monthName,
	monthOf,
	nextMonth,
	shownMonth,
	weeksOf,
} from "./calendar";

describe("a month", () => {
	it("is a year and one of its twelve months", () => {
		for (const month of ["2026-12", "2027-01", "2027-10"])
			expect(isMonth(month)).toBe(true);
		for (const wrong of ["2026-13", "2026-00", "2026-1", "2026-12-01", "", 12])
			expect(isMonth(wrong)).toBe(false);
	});

	it("starts its weeks on Sunday and leaves other months' days out", () => {
		const december = weeksOf("2026-12");
		expect(december[0]).toEqual([
			null,
			null,
			"2026-12-01",
			"2026-12-02",
			"2026-12-03",
			"2026-12-04",
			"2026-12-05",
		]);
		expect(december.at(-1)).toEqual([
			"2026-12-27",
			"2026-12-28",
			"2026-12-29",
			"2026-12-30",
			"2026-12-31",
			null,
			null,
		]);
	});

	it.each([
		["2027-01", 31, 6],
		// Starts on a Monday.
		["2027-02", 28, 5],
		["2028-02", 29, 5],
		// Fills its weeks exactly.
		["2026-02", 28, 4],
	])("%s has %i days in %i weeks", (month, days, weeks) => {
		const all = weeksOf(month);
		expect(all).toHaveLength(weeks);
		expect(all.flat().filter(Boolean)).toHaveLength(days);
	});

	it("goes on across the year in both directions", () => {
		expect(nextMonth("2026-12")).toBe("2027-01");
		expect(nextMonth("2027-01", -1)).toBe("2026-12");
		expect(monthOf("2027-01-06")).toBe("2027-01");
	});
});

describe("the months of the archive", () => {
	const dates = ["2027-02-03", "2026-12-24", "2026-12-01"];
	const shown = (asked: string | undefined, now: string) =>
		shownMonth(dates, asked, now);

	it("go from the first puzzle to the last, or to the current month", () => {
		const has = (month: string, now: string) => hasMonth(dates, month, now);
		expect(has("2026-11", "2026-12")).toBe(false);
		expect(has("2026-12", "2026-12")).toBe(true);
		// No puzzle of its own, but between two that have one.
		expect(has("2027-01", "2026-12")).toBe(true);
		expect(has("2027-02", "2026-12")).toBe(true);
		expect(has("2027-03", "2026-12")).toBe(false);
		expect(has("2027-03", "2027-03")).toBe(true);
		expect(has("2026-10", "2026-10")).toBe(false);
	});

	it("start with the current one, unless another is asked for", () => {
		expect(shown(undefined, "2026-12")).toBe("2026-12");
		expect(shown("2027-02", "2026-12")).toBe("2027-02");
		expect(shown("2027-03", "2026-12")).toBe("2026-12");
		expect(shown(undefined, "2027-05")).toBe("2027-05");
	});

	it("start with the first puzzle on a clock set before it", () => {
		expect(shown(undefined, "2026-10")).toBe("2026-12");
		expect(shown("2026-10", "2026-10")).toBe("2026-12");
		expect(shownMonth([], undefined, "2026-10")).toBe("2026-10");
	});
});

it("names days and months in Spanish", () => {
	expect(dayName("2026-12-25")).toBe("25 de diciembre");
	expect(longDayName("2027-01-01")).toBe("viernes 1 de enero");
	expect(monthName("2027-01")).toBe("enero de 2027");
});
