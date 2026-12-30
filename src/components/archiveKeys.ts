import {
	type FocusEvent,
	type KeyboardEvent,
	type MouseEvent,
	type RefObject,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { bottomDay } from "~/game/calendar";
import { alongButtons, isAlone, isUsable } from "./arrowKeys";
import { pressOnce } from "./pressable";

/** The calendar, or a place under it: a button of the row over the list (`Aleatorio` and the filters), or a puzzle of the list. */
export type Stop = "calendar" | { on: "button" | "puzzle"; at: number };

/**
 * Where a key leads in the archive, or null when there is nothing that way. The
 * row of buttons is between the calendar and the list, as the month changer is
 * over the days: from either side the arrows lead to `chosen`, the filter in
 * use. `PageUp` and `PageDown` go to the first puzzle of the day above or below,
 * and past the last day to the end of the list. `days` has the day of each puzzle.
 */
export function archiveTarget(
	key: string,
	from: Stop,
	{
		buttons,
		chosen,
		days,
		entry,
	}: {
		/** Which can be pressed. */
		buttons: readonly boolean[];
		chosen: number;
		days: readonly unknown[];
		/** The puzzle where `Tab` enters the list. */
		entry: number;
	},
): Stop | null {
	const puzzle = (at: number): Stop | null =>
		at in days ? { on: "puzzle", at } : null;
	const button = (at: number): Stop | null =>
		at === -1 ? null : { on: "button", at };
	if (from === "calendar") return key === "ArrowDown" ? button(chosen) : null;
	const { on, at } = from;
	if (on === "button")
		switch (key) {
			case "ArrowUp":
				return "calendar";
			case "ArrowDown":
				return puzzle(entry);
			default:
				return button(alongButtons(key, at, buttons));
		}
	const last = days.length - 1;
	switch (key) {
		case "ArrowUp":
			return at === 0 ? button(chosen) : puzzle(at - 1);
		case "ArrowDown":
			return puzzle(at + 1);
		case "Home":
			return puzzle(0);
		case "End":
			return puzzle(last);
		case "PageUp":
			return puzzle(
				Math.max(0, days.indexOf(days[days.indexOf(days[at]) - 1])),
			);
		case "PageDown": {
			const below = days.lastIndexOf(days[at]) + 1;
			return puzzle(Math.min(below, last));
		}
		default:
			return null;
	}
}

function partsOf(list: HTMLElement | null) {
	const buttons = [...(list?.querySelectorAll("button") ?? [])];
	const puzzles = [...(list?.querySelectorAll("a") ?? [])];
	return {
		buttons,
		puzzles,
		chosen: buttons.findIndex((el) => el.ariaPressed === "true"),
		entry: puzzles.findIndex((el) => el.tabIndex === 0),
	};
}

/**
 * The keyboard in the archive. `list` is for the element with the row of buttons
 * and the puzzles, and the rest for the one that also holds the calendar, whose
 * own keys come first. The puzzles, `ids` in the order of the list, are one stop
 * of `Tab`: `entry`, the last one that had the focus or the first in sight,
 * which is today's, because no later day is open.
 */
export function useArchiveKeys(ids: readonly number[]): {
	list: RefObject<HTMLElement | null>;
	entry: number | undefined;
	keys: {
		onClick: (event: MouseEvent) => void;
		onKeyDown: (event: KeyboardEvent) => void;
		onFocus: (event: FocusEvent) => void;
		onBlur: () => void;
	};
} {
	const list = useRef<HTMLElement>(null);
	/** The puzzle that has the focus. */
	const focused = useRef<Element | null>(null);
	const [last, setLast] = useState<number>();

	// After every commit: another filter, by the back button, or another month, by midnight, can take the puzzle away. The player pressed no key here, so the page stays where it is.
	useLayoutEffect(() => {
		if (!focused.current || focused.current.isConnected) return;
		focused.current = null;
		if (document.activeElement !== document.body) return;
		const { buttons, puzzles, chosen, entry } = partsOf(list.current);
		(puzzles[entry] ?? buttons[chosen])?.focus({ preventScroll: true });
	});

	return {
		list,
		entry: ids.find((id) => id === last) ?? ids[0],
		keys: {
			// Safari focuses no button that is clicked, and the arrows go on from there.
			onClick: ({ target }) =>
				(target as Element).closest("button")?.focus({ preventScroll: true }),
			onFocus: ({ target }) => {
				const at = partsOf(list.current).puzzles.indexOf(
					target as HTMLAnchorElement,
				);
				focused.current = at === -1 ? null : target;
				if (at !== -1) setLast(ids[at]);
			},
			// Not called when the puzzle goes away: React is changing the page then.
			onBlur: () => {
				focused.current = null;
			},
			onKeyDown: (event) => {
				pressOnce(event);
				if (event.defaultPrevented || !isAlone(event)) return;
				const { buttons, puzzles, chosen, entry } = partsOf(list.current);
				const from = event.target as HTMLElement;
				const button = buttons.indexOf(from as HTMLButtonElement);
				const puzzle = puzzles.indexOf(from as HTMLAnchorElement);
				if (button === -1 && puzzle === -1 && !from.dataset.date) return;
				const to = archiveTarget(
					event.key,
					button !== -1
						? { on: "button", at: button }
						: puzzle !== -1
							? { on: "puzzle", at: puzzle }
							: "calendar",
					{
						buttons: buttons.map(isUsable),
						chosen,
						days: puzzles.map((el) => el.closest("ol")),
						entry,
					},
				);
				if (!to) return;
				event.preventDefault();
				if (to === "calendar") focusCalendar();
				else (to.on === "button" ? buttons : puzzles)[to.at]?.focus();
			},
		},
	};
}

/** The last week of the calendar, in the column of the day where `Tab` enters it: the way down from there led here. */
function focusCalendar() {
	const entry = document.querySelector<HTMLElement>('[data-date][tabindex="0"]')
		?.dataset.date;
	if (!entry) return;
	document
		.querySelector<HTMLElement>(`[data-date="${bottomDay(entry)}"]`)
		?.focus();
}
