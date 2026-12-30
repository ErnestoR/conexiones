import type { Puzzle } from "../data/schema.ts";
import { currentDate, dateOf, dayOf } from "./daily.ts";

/** A calendar month, written `2026-12`. */
export type Month = string;

export function isMonth(value: unknown): value is Month {
	return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function monthOf(date: string): Month {
	return date.slice(0, 7);
}

export function nextMonth(month: Month, step: 1 | -1 = 1): Month {
	const first = new Date(`${month}-01`);
	first.setUTCMonth(first.getUTCMonth() + step);
	return first.toISOString().slice(0, 7);
}

/** Whether a calendar goes as far as a month: from the first one with a puzzle to the last or, in the archive, to the current one (`now`) when that is later. */
export function hasMonth(
	dates: readonly string[],
	month: Month,
	now?: Month,
): boolean {
	const months = dates.map(monthOf);
	return (
		months.some((other) => other <= month) &&
		((now !== undefined && month <= now) ||
			months.some((other) => other >= month))
	);
}

/**
 * The month the archive shows: the one asked for, if it goes that far, also when
 * nothing is open in it. Otherwise the one of the latest puzzles that are open,
 * which are the home page's, or of the first ones while none is.
 */
export function shownMonth(
	puzzles: readonly Pick<Puzzle, "date">[],
	asked: Month | undefined,
	today: number,
): Month {
	const dates = puzzles.map(({ date }) => date);
	const now = dateOf(today);
	if (asked !== undefined && hasMonth(dates, asked, monthOf(now))) return asked;
	return monthOf(currentDate(puzzles, today) ?? dates.sort()[0] ?? now);
}

/** The weeks of a month, Sunday first as on a Mexican calendar; null where the week belongs to another month. */
export function weeksOf(month: Month): (string | null)[][] {
	const first = dayOf(`${month}-01`);
	const length = dayOf(`${nextMonth(month)}-01`) - first;
	const blanks = new Date(`${month}-01`).getUTCDay();
	const weeks = Math.ceil((blanks + length) / 7);
	return Array.from({ length: weeks }, (_, week) =>
		Array.from({ length: 7 }, (_, weekday) => {
			const day = week * 7 + weekday - blanks;
			return day >= 0 && day < length ? dateOf(first + day) : null;
		}),
	);
}

/** The place of a date in its week: 0 on a Sunday, 6 on a Saturday. */
export function columnOf(date: string): number {
	return new Date(date).getUTCDay();
}

/** The first day of a month in a column of its calendar. */
export function topDay(month: Month, column: number): string {
	const first = `${month}-01`;
	return dateOf(dayOf(first) + ((column - columnOf(first) + 7) % 7));
}

/** The last day of its month in the column of a date. */
export function bottomDay(date: string): string {
	const below = dayTarget("ArrowDown", date);
	return below ? bottomDay(below) : date;
}

/**
 * The day that a key leads to from another, as in any calendar, or null when it
 * leads to none. Left and right go on into the next month or the one before, and
 * `PageUp` and `PageDown` to the same day there, or its last one. Up, down,
 * `Home` and `End` stay among the days in sight, which are the month's.
 */
export function dayTarget(key: string, date: string): string | null {
	const month = monthOf(date);
	const days = (by: number) => dateOf(dayOf(date) + by);
	const inSight = (to: string) => (monthOf(to) === month ? to : null);
	switch (key) {
		case "ArrowLeft":
			return days(-1);
		case "ArrowRight":
			return days(1);
		case "ArrowUp":
			return inSight(days(-7));
		case "ArrowDown":
			return inSight(days(7));
		case "Home":
			return inSight(days(-columnOf(date))) ?? `${month}-01`;
		case "End":
			return inSight(days(6 - columnOf(date))) ?? lastDay(month);
		case "PageUp":
		case "PageDown": {
			const there = nextMonth(month, key === "PageUp" ? -1 : 1);
			const same = `${there}-${date.slice(8)}`;
			return same < lastDay(there) ? same : lastDay(there);
		}
		default:
			return null;
	}
}

function lastDay(month: Month): string {
	return dateOf(dayOf(`${nextMonth(month)}-01`) - 1);
}

/** The day of a month where `Tab` enters its calendar: the one that had the focus last, or today, or the first that can be opened. */
export function entryDay(
	month: Month,
	last: string | null,
	today: string,
	open: readonly string[],
): string {
	const inSight = (date: string | null) =>
		date !== null && monthOf(date) === month;
	return [last, today, ...[...open].sort()].find(inSight) ?? `${month}-01`;
}

const format = (options: Intl.DateTimeFormatOptions) => {
	const formatter = new Intl.DateTimeFormat("es-MX", {
		...options,
		timeZone: "UTC",
	});
	return (date: string) => formatter.format(new Date(date));
};

const weekday = format({ weekday: "long" });
const monthAndYear = format({ month: "long", year: "numeric" });

/** `25 de diciembre` */
export const dayName = format({ day: "numeric", month: "long" });

/** `viernes 25 de diciembre` */
export function longDayName(date: string): string {
	return `${weekday(date)} ${dayName(date)}`;
}

/** `diciembre de 2026` */
export function monthName(month: Month): string {
	return monthAndYear(`${month}-01`);
}
