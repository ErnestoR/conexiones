import {
	type FocusEvent,
	type KeyboardEvent,
	type RefObject,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	columnOf,
	dayTarget,
	entryDay,
	type Month,
	monthOf,
	topDay,
} from "~/game/calendar";
import { alongButtons, isAlone, isUsable, useFirstArrow } from "./arrowKeys";

/** A day, or a button of the month changer: 0 is the month before, 1 the next one. */
export type Spot = { day: string } | { button: number };

/**
 * Where a key leads in the calendar, or null when there is nothing that way. The
 * month changer is the row above the days, as the buttons are the one below the
 * board: up from the first days goes to the nearer button that can be pressed,
 * and down from there back to `last`, the day the player came from or, in
 * another month, to the first one of its column. `buttons` says which can be
 * pressed.
 */
export function calendarTarget(
	key: string,
	from: Spot,
	{
		month,
		last,
		entry,
		buttons,
	}: {
		month: Month;
		last: string | null;
		/** Where `Tab` enters the days. */
		entry: string;
		buttons: readonly boolean[];
	},
): Spot | null {
	const button = (at: number): Spot | null =>
		at === -1 ? null : { button: at };
	if ("button" in from) {
		if (key !== "ArrowDown")
			return button(alongButtons(key, from.button, buttons));
		if (last === null || monthOf(last) === month) return { day: entry };
		return { day: topDay(month, columnOf(last)) };
	}
	const day = dayTarget(key, from.day);
	if (day) return { day };
	if (key !== "ArrowUp") return null;
	const near = columnOf(from.day) > 3 ? 1 : 0;
	return button(buttons[near] ? near : buttons.indexOf(true));
}

/** Up and down are left to the page, which they scroll. */
const SIDEWAYS = /^Arrow(Left|Right)$/;

function partsOf(area: HTMLElement | null) {
	return {
		buttons: [...(area?.querySelectorAll("button") ?? [])],
		dayAt: (date: string) =>
			area?.querySelector<HTMLElement>(`[data-date="${date}"]`),
	};
}

/**
 * The keyboard in a results calendar, for the element that holds the month
 * changer and the days. The days are one stop of `Tab`, the one of `entry`, and
 * the keys go from one to the next, on into the months that `has` allows.
 */
export function useCalendarKeys({
	month,
	today,
	open,
	has,
	onMonth,
}: {
	month: Month;
	today: string;
	/** The dates that can be opened. */
	open: readonly string[];
	has: (month: Month) => boolean;
	onMonth: (month: Month) => void;
}): {
	ref: RefObject<HTMLElement | null>;
	entry: string;
	onKeyDown: (event: KeyboardEvent) => void;
	onFocus: (event: FocusEvent) => void;
	onBlur: () => void;
} {
	const ref = useRef<HTMLElement>(null);
	/** The day that has the focus, or that gets it when its month is in sight. */
	const focused = useRef<string | null>(null);
	const [last, setLast] = useState<string | null>(null);
	const entry = entryDay(month, last, today, open);

	// After every commit: another month takes away the day that had the focus, and may be the last one that a button leads to.
	useLayoutEffect(() => {
		const { buttons, dayAt } = partsOf(ref.current);
		const active = document.activeElement;
		if (focused.current && active === document.body)
			dayAt(focused.current)?.focus();
		else if (buttons.some((el) => el === active && !isUsable(el)))
			buttons.find(isUsable)?.focus();
	});

	useFirstArrow(ref, '[data-date][tabindex="0"]', SIDEWAYS);

	return {
		ref,
		entry,
		onFocus: ({ target }) => {
			const date = (target as HTMLElement).dataset.date ?? null;
			focused.current = date;
			if (date) setLast(date);
		},
		// Not called when the day goes away: React is changing the page then.
		onBlur: () => {
			focused.current = null;
		},
		onKeyDown: (event) => {
			// Held down, `Enter` would go through the months, and back from the last.
			if (event.key === "Enter" && event.repeat) event.preventDefault();
			if (!isAlone(event)) return;
			const { buttons, dayAt } = partsOf(ref.current);
			const at = buttons.indexOf(event.target as HTMLButtonElement);
			if (at === -1 && !focused.current) return;
			const to = calendarTarget(
				event.key,
				focused.current ? { day: focused.current } : { button: at },
				{ month, last, entry, buttons: buttons.map(isUsable) },
			);
			if (!to) return;
			event.preventDefault();
			if ("button" in to) {
				buttons[to.button]?.focus();
				return;
			}
			const there = monthOf(to.day);
			if (there !== month && !has(there)) return;
			// On its way to another month, the focus is still on a day of this one.
			const isOnItsWay =
				focused.current !== null && monthOf(focused.current) !== month;
			dayAt(to.day)?.focus();
			focused.current = to.day;
			if (there !== month || isOnItsWay) onMonth(there);
		},
	};
}
