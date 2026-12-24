import { describe, expect, it } from "vitest";
import { ConfigError } from "../src/config.js";
import {
	assertDateIsFree,
	type DayFlags,
	localDate,
	pickDate,
	resolveDays,
} from "../src/days.js";
import { runBatch } from "../src/pipeline/runBatch.js";
import { createFixtureProvider } from "../src/provider/fixtures.js";
import {
	createTempDirs,
	publishedPuzzle,
	seedPuzzle,
	snapshot,
	testConfig,
	testDeps,
} from "./helpers.js";

const TODAY = "2026-12-24";
const resolved = (flags: Partial<DayFlags>) =>
	resolveDays({ count: 1, ...flags }, TODAY);

describe("resolveDays", () => {
	it("gives days from today, or from the day asked for, also a past one", () => {
		expect(resolved({ count: 5 })).toEqual({ from: TODAY });
		expect(resolved({ count: 5, from: "2026-12-10" })).toEqual({
			from: "2026-12-10",
		});
	});

	it("gives one puzzle its day, with a theme or without", () => {
		expect(resolved({ date: "2026-12-25", theme: "navidad" })).toEqual({
			on: "2026-12-25",
		});
		expect(resolved({ date: "2026-12-30" })).toEqual({ on: "2026-12-30" });
	});

	it.each<[string, Partial<DayFlags>, string]>([
		["a theme without its day", { theme: "navidad" }, "--theme needs --date"],
		[
			"a theme from a day on",
			{ theme: "navidad", from: "2026-12-24" },
			"--theme needs --date",
		],
		["one day for several", { date: "2026-12-25", count: 2 }, "--count 2"],
		[
			"both flags",
			{ date: "2026-12-25", from: "2026-12-25" },
			"do not go together",
		],
		["an impossible day", { from: "2026-02-30" }, "--from expects"],
		["another format", { date: "25-12-2026" }, "--date expects"],
		["the wrong year", { date: "2025-12-25" }, "before the first day"],
	])("rejects %s", (_, flags, message) => {
		expect(() => resolved(flags)).toThrow(ConfigError);
		expect(() => resolved(flags)).toThrow(message);
	});

	it("reads today from this machine's calendar", () => {
		expect(localDate(new Date(2026, 11, 5, 23, 59))).toBe("2026-12-05");
	});
});

const TAKEN = [
	publishedPuzzle(1),
	{ ...publishedPuzzle(2), date: "2026-12-26" },
	{
		...publishedPuzzle(3),
		difficulty: "medium" as const,
		tiles: "pictogram" as const,
		date: "2026-12-26",
	},
];

describe("pickDate", () => {
	it("is the first free day of the type; other types and undated puzzles take none", () => {
		const from = { from: "2026-12-26" };
		expect(pickDate(from, "hard", TAKEN)).toBe("2026-12-27");
		expect(pickDate(from, "pictogram", TAKEN)).toBe("2026-12-27");
		expect(pickDate(from, "medium", TAKEN)).toBe("2026-12-26");
		expect(pickDate({ on: "2026-12-25" }, "medium", TAKEN)).toBe("2026-12-25");
	});

	it("is none when the one day asked for has that type", () => {
		expect(pickDate({ on: "2026-12-26" }, "hard", TAKEN)).toBeNull();
		expect(pickDate({ on: "2026-12-26" }, "medium", TAKEN)).toBe("2026-12-26");
	});
});

describe("assertDateIsFree", () => {
	it("refuses a day that has that type, before any model call", () => {
		const day = { on: "2026-12-26" };
		expect(() => assertDateIsFree(day, "hard", TAKEN)).toThrow(
			"2026-12-26 already has its hard puzzle, #2.",
		);
		assertDateIsFree(day, "medium", TAKEN);
		assertDateIsFree({ on: "2026-12-27" }, "hard", TAKEN);
		assertDateIsFree({ from: "2026-12-26" }, "hard", TAKEN);
	});
});

describe("a batch", () => {
	it("dates every accepted puzzle, skips the holidays, and touches no published file", async () => {
		const dirs = await createTempDirs();
		await seedPuzzle(dirs.puzzlesDir, 1, { date: "2026-12-23" });
		const before = await snapshot(dirs.puzzlesDir);
		const batch = await runBatch(
			testDeps(createFixtureProvider("text"), testConfig(dirs)),
			{ count: 2, dryRun: false, days: { from: "2026-12-23" } },
		);
		expect(batch.lines.map(({ date }) => date)).toEqual([
			"2026-12-26",
			"2026-12-27",
		]);
		const { "002.json": second, ...rest } = await snapshot(dirs.puzzlesDir);
		expect(Object.keys(JSON.parse(second ?? "")).slice(0, 5)).toEqual([
			"id",
			"language",
			"difficulty",
			"date",
			"words",
		]);
		expect(rest["001.json"]).toBe(before["001.json"]);
	});

	it("starts today, and gives the same days in a dry run", async () => {
		const dirs = await createTempDirs();
		const batch = await runBatch(
			{
				...testDeps(createFixtureProvider("text"), testConfig(dirs)),
				now: () => new Date(2026, 11, 30, 9),
			},
			{ count: 2, dryRun: true, mock: true },
		);
		expect(batch.lines.map(({ date }) => date)).toEqual([
			"2026-12-30",
			"2027-01-02",
		]);
	});
});
