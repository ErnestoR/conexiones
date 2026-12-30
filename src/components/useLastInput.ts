import { useEffect } from "react";

const MODIFIERS = new Set(["Alt", "AltGraph", "Control", "Meta", "Shift"]);

/**
 * Whether a key says that the player is at the keyboard. A modifier alone or a
 * shortcut of the browser or the system does not: players with a mouse use them
 * too. `Option` + `Tab` does, because it is how Safari goes to the next button.
 */
export function isPlayerKey({
	key,
	altKey,
	ctrlKey,
	metaKey,
}: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">): boolean {
	if (MODIFIERS.has(key) || ctrlKey || metaKey) return false;
	return !altKey || key === "Tab";
}

/**
 * Marks the page while the last thing used was the keyboard, for the ring of
 * what gets the focus from the page itself, a heading or a button in a dialog
 * (`styles.css`). The browser alone shows it there also to a player who has only
 * clicked: Safari often, and any browser when a dialog opens with the page.
 */
export function useLastInput(): void {
	useEffect(() => {
		const mark = (on: boolean) =>
			document.documentElement.toggleAttribute("data-by-key", on);
		const onKey = (event: KeyboardEvent) => {
			if (isPlayerKey(event)) mark(true);
		};
		const onPointer = () => mark(false);
		window.addEventListener("keydown", onKey, true);
		window.addEventListener("pointerdown", onPointer, true);
		return () => {
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("pointerdown", onPointer, true);
		};
	}, []);
}
