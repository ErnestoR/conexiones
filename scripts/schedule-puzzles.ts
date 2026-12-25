// The calendar of the puzzles: which days and types are filled or missing.
//   pnpm schedule:puzzles                       prints it
//   pnpm schedule:puzzles --write [--from DAY]  gives each puzzle without a date the first free
//                                               day of its type, from today or from DAY
//   pnpm schedule:puzzles 37=2026-12-26 ...     gives these puzzles these days
// The date lives in each puzzle's file. Nothing is written unless every day asked for is free.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { nextFreeDate } from "../src/data/schedule.ts";
import {
	AUDIENCES,
	DAILY_TYPES,
	DAY_TYPES,
	type DayType,
	DIFFICULTY_TIERS,
	dayType,
	FIRST_DATE,
	isPlaceholderId,
	TILE_KINDS,
} from "../src/data/schema.ts";
import { THEMES, themeOfDay } from "../src/data/themes.ts";
import { nextMonth } from "../src/game/calendar.ts";
import { dateOf, dayNumber, dayOf } from "../src/game/daily.ts";
import { PUZZLES_DIR, puzzleFileNames } from "./puzzle-files.ts";

const isDate = (text: string) =>
	z.iso.date().safeParse(text).success && text >= FIRST_DATE;

/** What decides a puzzle's day; the rest of the file is `pnpm validate:puzzles`'s business. */
const entrySchema = z.object({
	id: z.number(),
	audience: z.enum(AUDIENCES).optional(),
	difficulty: z.enum(DIFFICULTY_TIERS),
	tiles: z.enum(TILE_KINDS).default("text"),
	theme: z.string().optional(),
	date: z.iso.date().optional(),
});

export interface Entry {
	id: number;
	file: string;
	type: DayType;
	themed: boolean;
	date: string | null;
}

export function readEntries(dir: string): Entry[] {
	return puzzleFileNames(dir).flatMap((file) => {
		const parsed = entrySchema.safeParse(
			JSON.parse(readFileSync(join(dir, file), "utf8")),
		);
		if (!parsed.success)
			throw new Error(`${file}: ${z.prettifyError(parsed.error)}`);
		const { id, theme, date = null } = parsed.data;
		if (isPlaceholderId(id)) return [];
		const type = dayType(parsed.data);
		return [{ id, file, type, themed: theme !== undefined, date }];
	});
}

/** The entries with the days asked for, `37=2026-12-26`. Throws with everything that is wrong with them. */
export function assignDays(
	entries: readonly Entry[],
	asked: readonly string[],
	today: string,
): Entry[] {
	const issues: string[] = [];
	const days = new Map<number, string>();
	for (const text of asked) {
		const [, id, date = ""] = /^(\d+)=(\S+)$/.exec(text) ?? [];
		if (!id || !isDate(date))
			issues.push(
				`"${text}" is not a puzzle and its day, such as 37=2026-12-26`,
			);
		else if (days.has(Number(id))) issues.push(`#${Number(id)} is asked twice`);
		else days.set(Number(id), date);
	}
	for (const id of days.keys())
		if (!entries.some((entry) => entry.id === id))
			issues.push(`there is no puzzle #${id}`);
	const result = entries.map((entry) => {
		const date = days.get(entry.id) ?? entry.date;
		if (entry.date && entry.date <= today && date !== entry.date)
			issues.push(
				`#${entry.id} opened on ${entry.date}: a day that players have seen stays as it is`,
			);
		return { ...entry, date };
	});
	const taken = new Map<string, number>();
	for (const { id, type, date } of result) {
		if (!date) continue;
		const other = taken.get(`${date} ${type}`);
		if (other)
			issues.push(
				`${date} cannot have two ${type} puzzles: #${other} and #${id}`,
			);
		taken.set(`${date} ${type}`, id);
	}
	if (issues.length > 0) throw new Error(issues.join("\n"));
	return result;
}

/** The entries with a day for each one that had none, by number: the first free one of its type. */
export function fillDays(entries: readonly Entry[], from: string): Entry[] {
	const undated = entries.filter(({ themed, date }) => themed && !date);
	if (undated.length > 0)
		throw new Error(
			`A themed puzzle is given its day by hand. Say it: pnpm schedule:puzzles ${undated.map(({ id }) => `${id}=<day>`).join(" ")}`,
		);
	const taken = entries.flatMap(({ type, date }) =>
		date ? [{ type, date }] : [],
	);
	return entries.map((entry) => {
		if (entry.date) return entry;
		const date = nextFreeDate(taken, entry.type, from);
		taken.push({ type: entry.type, date });
		return { ...entry, date };
	});
}

/** Puts each new date in its file, before the words, and leaves the rest of the file as it was. */
export function writeDays(
	dir: string,
	before: readonly Entry[],
	after: readonly Entry[],
): Entry[] {
	const changed = after.filter(
		({ date }, i) => date !== (before[i] as Entry).date,
	);
	for (const { file, date } of changed) {
		const path = join(dir, file);
		const keys = Object.entries(
			JSON.parse(readFileSync(path, "utf8")) as object,
		).filter(([key]) => key !== "date");
		const words = keys.findIndex(([key]) => key === "words");
		const data = Object.fromEntries(keys.toSpliced(words, 0, ["date", date]));
		writeFileSync(path, `${JSON.stringify(data, null, "\t")}\n`);
	}
	return changed;
}

/**
 * One line per day, from the first that has a puzzle to the end of the last
 * one's month, and then what is missing. A hard or a kids puzzle is shown, never missed.
 */
export function calendar(entries: readonly Entry[]): string[] {
	const dates = entries.flatMap(({ date }) => date ?? []).sort();
	const [first, last] = [dates[0], dates.at(-1)];
	if (!first || !last) return ["No puzzle has a date."];
	const end = dayOf(`${nextMonth(last.slice(0, 7))}-01`);
	const missing = new Map<DayType, number>(
		DAILY_TYPES.map((type) => [type, 0]),
	);
	const lines: string[] = [];
	let complete = 0;
	for (let day = dayOf(first); day < end; day += 1) {
		const date = dateOf(day);
		const theme = themeOfDay(date);
		const filled = DAY_TYPES.flatMap((type) =>
			entries.filter((entry) => entry.date === date && entry.type === type),
		);
		const gaps = DAILY_TYPES.filter(
			(type) => !filled.some((entry) => entry.type === type),
		);
		for (const type of gaps) missing.set(type, (missing.get(type) ?? 0) + 1);
		if (gaps.length === 0) complete += 1;
		lines.push(
			[
				date,
				...filled.map(({ type, id }) => `${type} #${id}`),
				...(gaps.length > 0 ? [`missing ${gaps.join(", ")}`] : []),
				...(theme ? [`(kept for ${THEMES[theme].name})`] : []),
			].join("  "),
		);
	}
	const total = [...missing].map(([type, count]) => `${count} ${type}`);
	return [
		...lines,
		`${complete} of ${lines.length} days complete. Missing: ${total.join(", ")}.`,
	];
}

function main(): void {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: { write: { type: "boolean" }, from: { type: "string" } },
	});
	const today = dateOf(dayNumber());
	const { write, from = today } = values;
	if (!isDate(from))
		throw new Error(`--from ${from} is not a day such as ${today}`);
	if (values.from && !write) throw new Error("--from goes with --write");
	const before = readEntries(PUZZLES_DIR);
	let after = assignDays(before, positionals, today);
	if (write) after = fillDays(after, from);
	for (const line of calendar(after)) console.log(line);
	for (const { id, date } of writeDays(PUZZLES_DIR, before, after))
		console.log(`✔ #${id} is now for ${date}`);
	const undated = after.filter(({ date }) => !date).map(({ id }) => `#${id}`);
	if (undated.length > 0)
		console.log(
			`· without a date: ${undated.join(", ")}. \`pnpm schedule:puzzles --write\` gives each the first free day of its type`,
		);
}

if (import.meta.main) {
	try {
		main();
	} catch (error) {
		console.error(`✖ ${(error as Error).message}`);
		process.exit(1);
	}
}
