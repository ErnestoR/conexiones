import { z } from "zod";
import type { ResolvedConfig } from "./config.js";
import { ConfigError } from "./config.js";
import {
	type DayType,
	dayType,
	FIRST_DATE,
	nextFreeDate,
	type Scheduled,
} from "./game.js";
import type { Puzzle } from "./schema/puzzle.js";

/** The days a batch gets: one chosen day for its only puzzle, or the free ones of its type from a day on. */
export type Days = { on: string } | { from: string };

export interface DayFlags {
	date?: string | undefined;
	from?: string | undefined;
	theme?: string | undefined;
	/** Puzzles in the batch: a day has one of each type. */
	count: number;
}

/** Today in this machine's calendar, written `2026-12-25`. */
export function localDate(now: Date): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Pure: checks `--date` and `--from`. Without either, days are given from today on. */
export function resolveDays(flags: DayFlags, today: string): Days {
	const { date, from, theme, count } = flags;
	for (const [flag, day] of Object.entries({
		"--date": date,
		"--from": from,
	})) {
		if (day === undefined) {
			continue;
		}
		if (!z.iso.date().safeParse(day).success) {
			throw new ConfigError(
				`${flag} expects a calendar day such as 2026-12-25, got "${day}".`,
			);
		}
		if (day < FIRST_DATE) {
			throw new ConfigError(
				`${flag} ${day} is before the first day of the calendar, ${FIRST_DATE}.`,
			);
		}
	}
	if (date === undefined) {
		if (theme !== undefined) {
			throw new ConfigError(
				"--theme needs --date: a themed puzzle is given its day by hand.",
			);
		}
		return { from: from ?? today };
	}
	if (from !== undefined) {
		throw new ConfigError("--date and --from do not go together.");
	}
	if (count !== 1) {
		throw new ConfigError(
			`--date is the day of one puzzle: it cannot be combined with --count ${count}.`,
		);
	}
	return { on: date };
}

/**
 * One world of each list for the puzzle of a day, so that puzzles made at the
 * same time, which cannot see each other, start from different ideas. None on
 * an ordinary run, nor when a subject already says where the groups come from.
 */
export function startingWorlds(
	{ audiences, commission, output }: ResolvedConfig,
	date: string,
): string[] {
	if (!output.audience || commission) {
		return [];
	}
	const day = Date.parse(date) / 86_400_000;
	return audiences[output.audience].worlds.map(
		(list) => list[day % list.length] as string,
	);
}

/** The type of every puzzle in a batch. */
export function batchType({ output }: ResolvedConfig): DayType {
	return dayType(output);
}

function scheduled(puzzles: readonly Puzzle[]): Scheduled[] {
	return puzzles.flatMap((puzzle) =>
		puzzle.date ? [{ date: puzzle.date, type: dayType(puzzle) }] : [],
	);
}

/** The puzzle that already has the day of a `--date` run, if there is one. */
function holderOf(
	days: Days,
	type: DayType,
	puzzles: readonly Puzzle[],
): Puzzle | undefined {
	return puzzles.find(
		(puzzle) =>
			"on" in days && puzzle.date === days.on && dayType(puzzle) === type,
	);
}

/** The day for the next puzzle of a type, given the ones that have theirs; null when the one day asked for is taken. */
export function pickDate(
	days: Days,
	type: DayType,
	puzzles: readonly Puzzle[],
): string | null {
	if ("on" in days) {
		return holderOf(days, type, puzzles) ? null : days.on;
	}
	return nextFreeDate(scheduled(puzzles), type, days.from);
}

/** Stops a run whose day is taken before it pays for a model call; `pnpm validate:puzzles` would refuse the result. */
export function assertDateIsFree(
	days: Days,
	type: DayType,
	published: readonly Puzzle[],
): void {
	const taken = holderOf(days, type, published);
	if (taken) {
		throw new ConfigError(
			`${taken.date} already has its ${type} puzzle, #${taken.id}.`,
		);
	}
}
