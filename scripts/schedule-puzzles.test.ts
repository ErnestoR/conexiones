import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	assignDays,
	calendar,
	type Entry,
	fillDays,
	readEntries,
	writeDays,
} from "./schedule-puzzles";

const entry = (id: number, date: string | null, rest: Partial<Entry> = {}) => ({
	id,
	file: `${String(id).padStart(3, "0")}.json`,
	type: "easy" as const,
	themed: false,
	date,
	...rest,
});
const TODAY = "2026-12-24";
const days = (entries: Entry[]) => entries.map(({ date }) => date);

describe("assignDays", () => {
	const entries = [
		entry(1, "2026-12-01"),
		entry(2, "2026-12-30"),
		entry(3, null, { themed: true }),
		entry(4, null, { type: "medium" }),
	];

	it("gives the puzzles their days, also several on one", () => {
		expect(
			days(assignDays(entries, ["3=2026-12-25", "004=2026-12-25"], TODAY)),
		).toEqual(["2026-12-01", "2026-12-30", "2026-12-25", "2026-12-25"]);
	});

	it("moves a puzzle that has not opened, and swaps two", () => {
		expect(
			days(assignDays(entries, ["2=2027-01-02", "3=2026-12-30"], TODAY)),
		).toEqual(["2026-12-01", "2027-01-02", "2026-12-30", null]);
	});

	it.each([
		[
			"a day that is taken by its type",
			["3=2026-12-30"],
			"two easy puzzles: #2 and #3",
		],
		["a puzzle that has opened", ["1=2026-12-28"], "#1 opened on 2026-12-01"],
		["a puzzle that does not exist", ["9=2026-12-28"], "no puzzle #9"],
		["an impossible day", ["3=2026-02-30"], '"3=2026-02-30" is not'],
		["a slip in the year", ["3=2025-12-26"], '"3=2025-12-26" is not'],
		["something else", ["3"], '"3" is not'],
		["one puzzle twice", ["3=2026-12-26", "3=2026-12-27"], "#3 is asked twice"],
	])("refuses %s", (_, asked, message) => {
		expect(() => assignDays(entries, asked, TODAY)).toThrow(message);
	});

	it("says everything that is wrong at once", () => {
		expect(() => assignDays(entries, ["9=x", "8=2027-01-01"], TODAY)).toThrow(
			/"9=x"[\s\S]*#8/,
		);
	});
});

describe("fillDays", () => {
	it("gives each type its own first free day, in number order", () => {
		const filled = fillDays(
			[
				entry(1, "2026-12-26"),
				entry(2, null),
				entry(3, null, { type: "pictogram" }),
				entry(4, null),
				entry(5, null, { type: "medium" }),
			],
			TODAY,
		);
		expect(days(filled)).toEqual([
			"2026-12-26",
			"2026-12-27",
			"2026-12-26",
			"2026-12-28",
			"2026-12-26",
		]);
		expect(fillDays(filled, TODAY)).toEqual(filled);
	});

	it("does not guess a themed puzzle's day", () => {
		expect(() => fillDays([entry(7, null, { themed: true })], TODAY)).toThrow(
			"pnpm schedule:puzzles 7=<day>",
		);
	});
});

describe("the files", () => {
	const puzzle = (id: number, rest: object = {}) => ({
		id,
		language: "es-MX",
		difficulty: "medium",
		...rest,
		words: ["Uno", "Dos"],
		groups: [],
	});
	const folder = (...puzzles: { id: number }[]) => {
		const dir = mkdtempSync(join(tmpdir(), "conexiones-schedule-"));
		for (const p of puzzles)
			writeFileSync(
				join(dir, `${String(p.id).padStart(3, "0")}.json`),
				`${JSON.stringify(p, null, "\t")}\n`,
			);
		return dir;
	};

	it("are read by type, without the placeholders", () => {
		const dir = folder(
			puzzle(1, { tiles: "pictogram", date: "2026-12-01" }),
			puzzle(2, { theme: "navidad" }),
			puzzle(3, { audience: "kids", tiles: "pictogram" }),
			puzzle(4, { audience: "kids", difficulty: "easy" }),
			puzzle(901),
		);
		expect(readEntries(dir)).toEqual([
			entry(1, "2026-12-01", { type: "pictogram" }),
			entry(2, null, { type: "medium", themed: true }),
			entry(3, null, { type: "kids" }),
			entry(4, null, { type: "kids" }),
		]);
	});

	it("get the date before the words, and nothing else changes", () => {
		const dir = folder(
			puzzle(1, { theme: "navidad" }),
			puzzle(2, { date: "2026-12-26" }),
			puzzle(3, { date: "2026-12-27" }),
		);
		const read = (name: string) => readFileSync(join(dir, name), "utf8");
		const untouched = read("003.json");
		const before = readEntries(dir);
		const after = assignDays(before, ["1=2026-12-25", "2=2026-12-28"], TODAY);
		expect(writeDays(dir, before, after).map(({ id }) => id)).toEqual([1, 2]);
		expect(read("001.json")).toBe(
			`${JSON.stringify(puzzle(1, { theme: "navidad", date: "2026-12-25" }), null, "\t")}\n`,
		);
		expect(read("002.json")).toBe(
			`${JSON.stringify(puzzle(2, { date: "2026-12-28" }), null, "\t")}\n`,
		);
		expect(read("003.json")).toBe(untouched);
	});
});

describe("calendar", () => {
	it("has every day to the end of the last month; three types make a day complete", () => {
		const lines = calendar([
			entry(1, "2026-12-30"),
			entry(2, "2026-12-30", { type: "medium" }),
			entry(3, "2026-12-30", { type: "pictogram" }),
			entry(4, "2026-12-29", { type: "hard" }),
		]);
		expect(lines).toEqual([
			"2026-12-29  hard #4  missing easy, medium, pictogram",
			"2026-12-30  easy #1  medium #2  pictogram #3",
			"2026-12-31  missing easy, medium, pictogram  (kept for Año Nuevo)",
			"1 of 3 days complete. Missing: 2 easy, 2 medium, 2 pictogram.",
		]);
	});

	it("shows the kids puzzles, and never misses one", () => {
		const lines = calendar([
			entry(1, "2026-12-30", { type: "kids" }),
			entry(2, "2026-12-31"),
			entry(3, "2026-12-31", { type: "medium" }),
			entry(4, "2026-12-31", { type: "pictogram" }),
		]);
		expect(lines).toEqual([
			"2026-12-30  kids #1  missing easy, medium, pictogram",
			"2026-12-31  easy #2  medium #3  pictogram #4  (kept for Año Nuevo)",
			"1 of 2 days complete. Missing: 1 easy, 1 medium, 1 pictogram.",
		]);
	});

	it("says so when nothing has a date", () => {
		expect(calendar([entry(1, null)])).toEqual(["No puzzle has a date."]);
	});
});
