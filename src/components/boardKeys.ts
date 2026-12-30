import {
	type FocusEvent,
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import { GROUP_SIZE } from "~/game/engine";
import { pressOnce } from "./pressable";

/** A tile, by its place on the board, or a button under it, by its place in the row. */
export interface Place {
	on: "tile" | "button";
	at: number;
}

/**
 * Where an arrow key leads, or null when there is nothing that way. The buttons
 * under the board are its next row: down from the last tiles goes to `Enviar`
 * once it can be pressed, or else to the first button that can, and up from a
 * button goes to the tile over it. `buttons` says which can be pressed.
 */
export function arrowTarget(
	key: string,
	{ on, at }: Place,
	tiles: number,
	buttons: readonly boolean[],
): Place | null {
	const tile = (to: number): Place => ({ on: "tile", at: to });
	const button = (to: number): Place | null =>
		to === -1 ? null : { on: "button", at: to };
	const column = at % GROUP_SIZE;
	if (on === "tile")
		switch (key) {
			case "ArrowLeft":
				return column > 0 ? tile(at - 1) : null;
			case "ArrowRight":
				return column < GROUP_SIZE - 1 ? tile(at + 1) : null;
			case "ArrowUp":
				return at >= GROUP_SIZE ? tile(at - GROUP_SIZE) : null;
			case "ArrowDown":
				if (at + GROUP_SIZE < tiles) return tile(at + GROUP_SIZE);
				return button(
					buttons.at(-1) ? buttons.length - 1 : buttons.indexOf(true),
				);
			default:
				return null;
		}
	switch (key) {
		case "ArrowLeft":
			return button(buttons.slice(0, at).lastIndexOf(true));
		case "ArrowRight":
			return button(buttons.indexOf(true, at + 1));
		case "ArrowUp":
			return tiles > 0 ? tile(tiles - GROUP_SIZE + column) : null;
		default:
			return null;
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

/** With another key, an arrow is the browser's or the screen reader's. */
export const isAlone = (event: KeyboardEvent | globalThis.KeyboardEvent) =>
	!(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey);

function partsOf(area: HTMLElement | null) {
	const all = [...(area?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
	return {
		tile: all.filter((el) => el.dataset.word !== undefined),
		button: all.filter((el) => el.dataset.word === undefined),
	};
}

/**
 * The keyboard on the board and the buttons under it, for the element that
 * holds both. The arrows move the focus; `Tab` goes from one to the next, as on
 * any page. A tile that leaves the board with the focus on it passes it on.
 *
 * While the game is on, the first arrow leads to the first tile: nobody has to
 * find the board with `Tab`, which in Safari skips every button.
 */
export function useBoardKeys(playing: boolean): {
	ref: RefObject<HTMLDivElement | null>;
	onKeyDown: (event: KeyboardEvent) => void;
	onFocus: (event: FocusEvent) => void;
	onBlur: () => void;
} {
	const ref = useRef<HTMLDivElement>(null);
	/** The tile that has the focus, and its place. */
	const focused = useRef<{ tile: Element; at: number } | null>(null);

	// After every commit: any of them can take the tile away.
	useLayoutEffect(() => {
		if (!focused.current || focused.current.tile.isConnected) return;
		const { at } = focused.current;
		focused.current = null;
		if (document.activeElement !== document.body) return;
		const { tile, button } = partsOf(ref.current);
		const next = tile[Math.min(at, tile.length - 1)] ?? button.at(-1);
		next?.focus({ preventScroll: true });
	});

	useEffect(() => {
		if (!playing) return;
		const onFirstArrow = (event: globalThis.KeyboardEvent) => {
			if (!event.key.startsWith("Arrow") || !isAlone(event)) return;
			if (!(event.target as Element).matches(NOWHERE)) return;
			if (document.querySelector(OVER_THE_PAGE)) return;
			const [first] = partsOf(ref.current).tile;
			if (!first) return;
			event.preventDefault();
			first.focus();
		};
		document.addEventListener("keydown", onFirstArrow);
		return () => document.removeEventListener("keydown", onFirstArrow);
	}, [playing]);

	return {
		ref,
		onFocus: ({ target }) => {
			const at = partsOf(ref.current).tile.indexOf(target as HTMLButtonElement);
			focused.current = at === -1 ? null : { tile: target, at };
		},
		// Not called when the tile goes away: React is changing the page then.
		onBlur: () => {
			focused.current = null;
		},
		onKeyDown: (event) => {
			pressOnce(event);
			if (!isAlone(event)) return;
			const parts = partsOf(ref.current);
			const from = event.target as HTMLButtonElement;
			const on = parts.tile.includes(from) ? "tile" : "button";
			const at = parts[on].indexOf(from);
			if (at === -1) return;
			const to = arrowTarget(
				event.key,
				{ on, at },
				parts.tile.length,
				parts.button.map((el) => !el.hasAttribute("aria-disabled")),
			);
			if (!to) return;
			event.preventDefault();
			parts[to.on][to.at]?.focus();
		},
	};
}
