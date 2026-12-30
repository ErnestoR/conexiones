import { describe, expect, it } from "vitest";
import {
	bottomDay,
	columnOf,
	dayName,
	dayTarget,
	entryDay,
	hasMonth,
	isMonth,
	longDayName,
	monthName,
	monthOf,
	nextMonth,
	shownMonth,
	topDay,
	weeksOf,
} from "./calendar";
import { dayOf } from "./daily";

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
	const puzzles = dates.map((date) => ({ date }));
	const shown = (asked: string | undefined, today: string) =>
		shownMonth(puzzles, asked, dayOf(today));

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

	it("end with the last puzzle when the current month does not count", () => {
		expect(hasMonth(dates, "2026-11")).toBe(false);
		expect(hasMonth(dates, "2026-12")).toBe(true);
		expect(hasMonth(dates, "2027-01")).toBe(true);
		expect(hasMonth(dates, "2027-02")).toBe(true);
		expect(hasMonth(dates, "2027-03")).toBe(false);
	});

	it("start with the current one, unless another is asked for", () => {
		expect(shown(undefined, "2026-12-24")).toBe("2026-12");
		expect(shown(undefined, "2027-02-03")).toBe("2027-02");
		expect(shown("2027-02", "2026-12-24")).toBe("2027-02");
		expect(shown("2027-03", "2026-12-24")).toBe("2026-12");
	});

	it("start with the latest open puzzle while the current one has none", () => {
		// It has none at all, one that is locked, or it is long after the last.
		expect(shown(undefined, "2027-01-01")).toBe("2026-12");
		expect(shown(undefined, "2027-02-02")).toBe("2026-12");
		expect(shown(undefined, "2027-05-20")).toBe("2027-02");
		// Asked for, an empty month shows as it is.
		expect(shown("2027-05", "2027-05-20")).toBe("2027-05");
		expect(shown("2027-01", "2027-05-20")).toBe("2027-01");
	});

	it("start with the first puzzle on a clock set before it", () => {
		expect(shown(undefined, "2026-10-09")).toBe("2026-12");
		expect(shown("2026-10", "2026-10-09")).toBe("2026-12");
		expect(shownMonth([], undefined, dayOf("2026-10-09"))).toBe("2026-10");
	});
});

describe("the keys on a day", () => {
	const go = (key: string, from: string) => dayTarget(key, from);

	it.each([
		["ArrowLeft", "2026-12-16", "2026-12-15"],
		["ArrowRight", "2026-12-16", "2026-12-17"],
		["ArrowUp", "2026-12-16", "2026-12-09"],
		["ArrowDown", "2026-12-16", "2026-12-23"],
		["Home", "2026-12-16", "2026-12-13"],
		["End", "2026-12-16", "2026-12-19"],
		["PageUp", "2027-01-16", "2026-12-16"],
		["PageDown", "2026-12-16", "2027-01-16"],
	])("%s leads from %s to %s", (key, from, to) => {
		expect(go(key, from)).toBe(to);
	});

	it("go on into the month beside, also across the year", () => {
		expect(go("ArrowRight", "2026-12-31")).toBe("2027-01-01");
		expect(go("ArrowLeft", "2027-01-01")).toBe("2026-12-31");
		expect(go("ArrowRight", "2027-02-28")).toBe("2027-03-01");
		expect(go("ArrowRight", "2028-02-28")).toBe("2028-02-29");
		expect(go("ArrowLeft", "2028-03-01")).toBe("2028-02-29");
	});

	it("land on the last day of a shorter month", () => {
		expect(go("PageDown", "2027-01-31")).toBe("2027-02-28");
		expect(go("PageDown", "2028-01-31")).toBe("2028-02-29");
		expect(go("PageUp", "2028-03-30")).toBe("2028-02-29");
		expect(go("PageUp", "2027-07-31")).toBe("2027-06-30");
		expect(go("PageDown", "2027-02-28")).toBe("2027-03-28");
	});

	it("up and down end with the days in sight", () => {
		// December starts on a Tuesday, so there is no Sunday over the 6th.
		for (const day of ["2026-12-01", "2026-12-05", "2026-12-06"])
			expect(go("ArrowUp", day)).toBeNull();
		expect(go("ArrowUp", "2026-12-08")).toBe("2026-12-01");
		for (const day of ["2026-12-25", "2026-12-26", "2026-12-31"])
			expect(go("ArrowDown", day)).toBeNull();
		expect(go("ArrowDown", "2026-12-24")).toBe("2026-12-31");
	});

	it("`Home` and `End` stay in a week that the month cuts", () => {
		expect(go("Home", "2026-12-03")).toBe("2026-12-01");
		expect(go("End", "2026-12-03")).toBe("2026-12-05");
		expect(go("Home", "2026-12-31")).toBe("2026-12-27");
		expect(go("End", "2026-12-29")).toBe("2026-12-31");
		expect(go("Home", "2026-12-06")).toBe("2026-12-06");
	});

	it("are no others", () => {
		for (const key of ["Enter", " ", "Tab", "a"])
			expect(go(key, "2026-12-16")).toBeNull();
	});
});

describe("the days of a month", () => {
	it("have a column, and each column a first day", () => {
		expect(columnOf("2026-12-06")).toBe(0);
		expect(columnOf("2026-12-05")).toBe(6);
		expect([0, 1, 2, 6].map((column) => topDay("2026-12", column))).toEqual([
			"2026-12-06",
			"2026-12-07",
			"2026-12-01",
			"2026-12-05",
		]);
		// Fills its weeks exactly.
		expect(topDay("2026-02", 0)).toBe("2026-02-01");
	});

	it("end with the last one of a column", () => {
		expect(bottomDay("2026-12-02")).toBe("2026-12-30");
		expect(bottomDay("2026-12-31")).toBe("2026-12-31");
		// A Saturday, which the last week does not have.
		expect(bottomDay("2026-12-05")).toBe("2026-12-26");
		expect(bottomDay("2028-02-01")).toBe("2028-02-29");
	});

	it("are entered on the last one used, or today, or the first that opens", () => {
		const open = ["2026-12-09", "2026-12-04"];
		const enter = (month: string, last: string | null, today: string) =>
			entryDay(month, last, today, open);
		expect(enter("2026-12", "2026-12-20", "2026-12-15")).toBe("2026-12-20");
		expect(enter("2026-12", "2027-01-20", "2026-12-15")).toBe("2026-12-15");
		expect(enter("2026-12", null, "2027-01-15")).toBe("2026-12-04");
		expect(entryDay("2027-02", null, "2027-01-15", [])).toBe("2027-02-01");
	});
});

it("names days and months in Spanish", () => {
	expect(dayName("2026-12-25")).toBe("25 de diciembre");
	expect(longDayName("2027-01-01")).toBe("viernes 1 de enero");
	expect(monthName("2027-01")).toBe("enero de 2027");
});
