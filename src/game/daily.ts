import type { Rotation, RotationEntry } from "../data/rotation.ts";

/** Day 0 of Conexiones. Saved streaks count from it, so it never moves. */
export const FIRST_DAY = "2026-12-23";

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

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
 * same time zone see the same puzzle and the puzzle changes at local midnight.
 */
export function dayNumber(now: Date = new Date()): number {
	const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
	return (today - Date.parse(FIRST_DAY)) / MS_PER_DAY;
}

/** The event puzzles by their date, written `2026-12-25`. */
export type EventDays = ReadonlyMap<string, number>;

export function eventDays(
	puzzles: readonly { id: number; date?: string | undefined }[],
): EventDays {
	return new Map(
		puzzles.flatMap(({ id, date }) =>
			date === undefined ? [] : [[date, id] as const],
		),
	);
}

/**
 * The number of the puzzle for a day: the event puzzle of that date, or else
 * the rotation's. An event moves nothing: the rotation's puzzle loses that
 * turn and every other day shows what it would have shown anyway. Undefined
 * when the day has neither, because every puzzle there is has a theme.
 */
export function dailyPuzzleId(
	rotation: Rotation,
	events: EventDays,
	day: number = dayNumber(),
): number | undefined {
	return events.get(dateOf(day)) ?? rotationPuzzleId(rotation, day);
}

/**
 * The rotation's puzzle for a day. The last entry that has started decides:
 * it shows `start` on its first day and goes on, one puzzle a day, through
 * every puzzle scheduled so far, over and over.
 */
export function rotationPuzzleId(
	{ entries }: Rotation,
	day: number,
): number | undefined {
	const started = entries.filter((entry) => dayOf(entry.from) <= day);
	// A clock set before the first entry counts back from it.
	const known = started.length > 0 ? started : entries.slice(0, 1);
	const current = known.at(-1);
	if (!current) return undefined;
	const ids = known.flatMap((entry) => entry.puzzles);
	const at = ids.indexOf(current.start) + day - dayOf(current.from);
	return ids[((at % ids.length) + ids.length) % ids.length];
}

/**
 * The entry that adds `puzzles` from a date on. They wait for puzzles that are
 * still on their first turn; once all have had one, the new ones go first.
 */
export function nextEntry(
	entries: readonly RotationEntry[],
	from: string,
	puzzles: readonly number[],
): RotationEntry {
	const scheduled = entries.flatMap((entry) => entry.puzzles);
	const last = entries.at(-1);
	const at = last
		? scheduled.indexOf(last.start) + dayOf(from) - dayOf(last.from)
		: 0;
	const start = [...scheduled, ...puzzles][Math.min(at, scheduled.length)];
	return { from, start: start as number, puzzles: [...puzzles] };
}

/** UTC+14, the first time zone to change date, plus an hour for the build, the deploy and cached pages. */
const HOURS_AHEAD = 15;
/** UTC-12, the last time zone to change date. */
const HOURS_BEHIND = 12;

/**
 * Gives the puzzles in `ids` that have no day yet their place in the rotation.
 * Themed puzzles never enter it, so `ids` must not have them.
 * `goLive` is the moment players get them. They start on the first date that
 * has not begun anywhere by then, so nobody's current puzzle changes. With
 * nothing scheduled (a set that replaced the old one) there is no current
 * puzzle to keep: the first one is today's.
 */
export function scheduleNew(
	rotation: Rotation,
	ids: readonly number[],
	goLive: Date,
): Rotation {
	const { entries } = rotation;
	const scheduled = new Set(entries.flatMap((entry) => entry.puzzles));
	const added = ids.filter((id) => !scheduled.has(id));
	if (added.length === 0) return rotation;
	const dateIn = (hours: number) =>
		new Date(goLive.getTime() + hours * MS_PER_HOUR).toISOString().slice(0, 10);
	const from =
		entries.length > 0 ? dateIn(HOURS_AHEAD + 24) : dateIn(-HOURS_BEHIND);
	return { entries: [...entries, nextEntry(entries, from, added)] };
}
