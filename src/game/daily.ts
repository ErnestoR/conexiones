/** First day of Conexiones. Day 0 shows puzzle #1; the list cycles after the last puzzle. */
export const FIRST_DAY = { year: 2026, month: 12, day: 23 } as const;

const MS_PER_DAY = 86_400_000;

function utcDayNumber(year: number, month: number, day: number): number {
	return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

/**
 * Days since FIRST_DAY in the player's local calendar, so both players in the
 * same time zone see the same puzzle and the puzzle changes at local midnight.
 */
export function dayNumber(now: Date = new Date()): number {
	const today = utcDayNumber(
		now.getFullYear(),
		now.getMonth() + 1,
		now.getDate(),
	);
	return today - utcDayNumber(FIRST_DAY.year, FIRST_DAY.month, FIRST_DAY.day);
}

/** Index into the puzzle list for a given day, cycling through the list. */
export function dailyPuzzleIndex(
	count: number,
	now: Date = new Date(),
): number {
	if (count <= 0) throw new Error("No puzzles");
	const day = dayNumber(now);
	return ((day % count) + count) % count;
}
