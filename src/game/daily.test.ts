import { afterEach, describe, expect, it, vi } from "vitest";
import {
	currentDate,
	dateOf,
	dayNumber,
	dayOf,
	isOpen,
	puzzlesOn,
	streakDay,
	untilMidnight,
} from "./daily";

const puzzle = (
	id: number,
	date: string,
	difficulty: "easy" | "medium" | "hard" = "easy",
	tiles: "text" | "pictogram" = "text",
) => ({ id, date, difficulty, tiles });

const PUZZLES = [
	puzzle(1, "2026-12-01", "hard"),
	puzzle(2, "2026-12-01"),
	puzzle(3, "2026-12-02"),
	puzzle(4, "2026-12-25", "medium", "pictogram"),
	puzzle(5, "2026-12-25"),
	puzzle(6, "2026-12-25", "medium"),
	puzzle(7, "2027-01-06", "medium"),
];

afterEach(() => vi.unstubAllEnvs());

describe("dayNumber", () => {
	it("is 0 on the first day and counts local calendar days, before it too", () => {
		expect(dayNumber(new Date(2026, 11, 23, 0))).toBe(0);
		expect(dayNumber(new Date(2026, 11, 23, 23, 59))).toBe(0);
		expect(dayNumber(new Date(2026, 11, 24, 0))).toBe(1);
		expect(dayNumber(new Date(2027, 0, 1, 12))).toBe(9);
		expect(dayNumber(new Date(2026, 11, 1, 12))).toBe(-22);
	});

	it("agrees with the dates in the puzzle files", () => {
		expect(dayOf("2027-01-01")).toBe(9);
		for (const date of ["2026-12-01", "2027-01-01", "2028-02-29"])
			expect(dateOf(dayOf(date))).toBe(date);
	});
});

describe("a puzzle opens", () => {
	it("at the start of its date, and stays open", () => {
		const [, , , christmas] = PUZZLES;
		const at = (day: string) => isOpen(christmas as never, dayOf(day));
		expect(at("2026-12-24")).toBe(false);
		expect(at("2026-12-25")).toBe(true);
		expect(at("2027-08-01")).toBe(true);
	});

	it.each([
		["America/Mexico_City", "2026-12-25T06:00Z"],
		["America/Tijuana", "2026-12-25T08:00Z"],
		["Europe/Madrid", "2026-12-24T23:00Z"],
		["Asia/Kolkata", "2026-12-24T18:30Z"],
		["Pacific/Kiritimati", "2026-12-24T10:00Z"],
		["Pacific/Pago_Pago", "2026-12-25T11:00Z"],
	])("in %s at its own midnight", (zone, midnight) => {
		vi.stubEnv("TZ", zone);
		const start = Date.parse(midnight);
		const openAt = (ms: number) =>
			isOpen({ date: "2026-12-25" }, dayNumber(new Date(ms)));
		expect(openAt(start - 60_000)).toBe(false);
		expect(openAt(start - 1)).toBe(false);
		expect(openAt(start)).toBe(true);
		expect(openAt(start + 60_000)).toBe(true);
		expect(untilMidnight(new Date(start - 1))).toBe(1);
		expect(untilMidnight(new Date(start - 60_000))).toBe(60_000);
		expect(untilMidnight(new Date(start))).toBe(86_400_000);
	});

	it("when the clocks change: the day is an hour longer or shorter", () => {
		vi.stubEnv("TZ", "Europe/Madrid");
		expect(untilMidnight(new Date("2027-03-28T00:00"))).toBe(23 * 3_600_000);
		expect(untilMidnight(new Date("2027-10-31T00:00"))).toBe(25 * 3_600_000);
	});
});

describe("puzzlesOn", () => {
	const ids = (date: string) => puzzlesOn(PUZZLES, date).map(({ id }) => id);

	it("gives what a day has, easy first and pictograms last, whatever types are missing", () => {
		expect(ids("2026-12-01")).toEqual([2, 1]);
		expect(ids("2026-12-02")).toEqual([3]);
		expect(ids("2026-12-25")).toEqual([5, 6, 4]);
		expect(ids("2027-01-06")).toEqual([7]);
		expect(ids("2026-12-03")).toEqual([]);
	});
});

describe("currentDate", () => {
	const on = (date: string) => currentDate(PUZZLES, dayOf(date));

	it("is the day itself when it has a puzzle, or else the latest one that had", () => {
		expect(on("2026-12-01")).toBe("2026-12-01");
		expect(on("2026-12-02")).toBe("2026-12-02");
		expect(on("2026-12-24")).toBe("2026-12-02");
		expect(on("2026-12-25")).toBe("2026-12-25");
		expect(on("2027-01-05")).toBe("2026-12-25");
	});

	it("stays on the last filled day from then on", () => {
		expect(on("2027-01-07")).toBe("2027-01-06");
		expect(on("2031-05-05")).toBe("2027-01-06");
	});

	it("is none before the first day, or without puzzles", () => {
		expect(on("2026-11-30")).toBeUndefined();
		expect(currentDate([], 0)).toBeUndefined();
	});
});

describe("streakDay", () => {
	const played = (date: string, today: string) =>
		streakDay(PUZZLES, { date }, dayOf(today));

	it("is the day of a daily puzzle and the one before it that had puzzles", () => {
		expect(played("2026-12-02", "2026-12-02")).toEqual({
			day: dayOf("2026-12-02"),
			before: dayOf("2026-12-01"),
		});
		expect(played("2026-12-25", "2026-12-25")?.before).toBe(
			dayOf("2026-12-02"),
		);
		expect(played("2026-12-01", "2026-12-01")?.before).toBeNull();
	});

	it("counts the last filled day while the days after it are empty", () => {
		expect(played("2026-12-02", "2026-12-20")?.day).toBe(dayOf("2026-12-02"));
	});

	it("is none for a puzzle of an earlier day", () => {
		expect(played("2026-12-01", "2026-12-02")).toBeNull();
	});
});
