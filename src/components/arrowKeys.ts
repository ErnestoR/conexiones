import { type KeyboardEvent, type RefObject, useEffect } from "react";

/** With another key, an arrow is the browser's or the screen reader's. */
export const isAlone = (event: KeyboardEvent | globalThis.KeyboardEvent) =>
	!(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey);

/** Whether a button can be pressed (`pressable`). */
export const isUsable = (button: Element) =>
	!button.hasAttribute("aria-disabled");

/** Where left and right lead in a row of buttons, past those that cannot be pressed. -1 when there is nothing that way. */
export function alongButtons(
	key: string,
	at: number,
	buttons: readonly boolean[],
): number {
	switch (key) {
		case "ArrowLeft":
			return buttons.slice(0, at).lastIndexOf(true);
		case "ArrowRight":
			return buttons.indexOf(true, at + 1);
		default:
			return -1;
	}
}

/**
 * Where the focus is while the player has not put it anywhere: on nothing, or
 * where the page left it, which is the heading or, once the rules or the menu
 * are closed, the button that opened them.
 */
const NOWHERE = "body, h1, [aria-haspopup]";
/** While one of these is open, the arrows are its own. */
const OVER_THE_PAGE = 'dialog[open], [role="menu"]';

/**
 * The first of these arrows leads into `area`, to the first element of
 * `target`, while the focus is nowhere: nobody has to find the place with `Tab`,
 * which in Safari skips every button.
 */
export function useFirstArrow(
	area: RefObject<HTMLElement | null>,
	target: string,
	arrows: RegExp,
	on = true,
): void {
	useEffect(() => {
		if (!on) return;
		const onKey = (event: globalThis.KeyboardEvent) => {
			if (!arrows.test(event.key) || !isAlone(event)) return;
			if (!(event.target as Element).matches(NOWHERE)) return;
			if (document.querySelector(OVER_THE_PAGE)) return;
			const first = area.current?.querySelector<HTMLElement>(target);
			if (!first) return;
			event.preventDefault();
			first.focus();
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [area, target, arrows, on]);
}
