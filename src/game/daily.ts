import { PUZZLE_TYPES, type Puzzle, puzzleType } from "../data/schema.ts";

/** Day 0 of Conexiones. Saved streaks count from it, so it never moves. Days before it are negative. */
export const FIRST_DAY = "2026-12-23";

const MS_PER_DAY = 86_400_000;

/** Day number of a calendar date written `2026-12-23`. */
export function dayOf(date: string): number {
	return (Date.parse(date) - Date.parse(FIRST_DAY)) / MS_PER_DAY;
}

/** The calendar date of a day number; the inverse of `dayOf`. */
export function dateOf(day: number): string {
	return new Date(Date.parse(FIRST_DAY) + day * MS_PER_DAY)
		.toISOString()
		.slice(0, 10);
}

/**
 * Days since FIRST_DAY in the player's local calendar, so both players in the
 * same time zone see the same puzzles and they change at local midnight.
 */
export function dayNumber(now: Date = new Date()): number {
	const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
	return (today - Date.parse(FIRST_DAY)) / MS_PER_DAY;
}

/** Milliseconds until the player's next local day begins. */
export function untilMidnight(now: Date = new Date()): number {
	const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
	return next.getTime() - now.getTime();
}

type Dated = Pick<Puzzle, "date">;
type Typed = Pick<Puzzle, "date" | "difficulty" | "tiles">;

/** A puzzle opens when its date begins where the player is, and stays open. */
export function isOpen({ date }: Dated, today: number): boolean {
	return dayOf(date) <= today;
}

/** The puzzles of a date, in the order a day plays them. A day can have any of the types, or none. */
export function puzzlesOn<T extends Typed>(
	puzzles: readonly T[],
	date: string,
): T[] {
	const place = (puzzle: T) => PUZZLE_TYPES.indexOf(puzzleType(puzzle));
	return puzzles
		.filter((puzzle) => puzzle.date === date)
		.sort((a, b) => place(a) - place(b));
}

/**
 * The date whose puzzles are the daily ones on a day: that day's or, when it
 * has none, the latest one's before it. Undefined while no puzzle is open.
 */
export function currentDate(
	puzzles: readonly Dated[],
	today: number,
): string | undefined {
	return puzzles
		.filter((puzzle) => isOpen(puzzle, today))
		.map(({ date }) => date)
		.sort()
		.at(-1);
}

/** Where a daily game stands in the streak. */
export interface StreakDay {
	/** Day number of the puzzle's date. */
	day: number;
	/** The last day before it that has puzzles: a day without any breaks no streak. Null on the first one. */
	before: number | null;
}

/** The streak day of a puzzle played on `today`; null when it is not one of the daily puzzles then. */
export function streakDay(
	puzzles: readonly Dated[],
	{ date }: Dated,
	today: number,
): StreakDay | null {
	if (date !== currentDate(puzzles, today)) return null;
	const day = dayOf(date);
	const before = currentDate(puzzles, day - 1);
	return { day, before: before === undefined ? null : dayOf(before) };
}
