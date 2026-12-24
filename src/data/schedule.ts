import { dateOf, dayOf } from "../game/daily.ts";
import type { PuzzleType } from "./schema.ts";
import { themeOfDay } from "./themes.ts";

/** A puzzle's place in the calendar. */
export interface Scheduled {
	date: string;
	type: PuzzleType;
}

/**
 * The first day from `from` on that has no puzzle of `type` yet. Days kept for
 * a theme are left alone: a themed puzzle is given its date by hand.
 */
export function nextFreeDate(
	taken: Iterable<Scheduled>,
	type: PuzzleType,
	from: string,
): string {
	const dates = new Set<string>();
	for (const puzzle of taken) if (puzzle.type === type) dates.add(puzzle.date);
	let day = dayOf(from);
	while (dates.has(dateOf(day)) || themeOfDay(dateOf(day))) day += 1;
	return dateOf(day);
}
