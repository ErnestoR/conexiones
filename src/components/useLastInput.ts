import { useEffect } from "react";

/**
 * Marks the page while the last thing used was the keyboard, for the ring of
 * what gets the focus from the page itself, a heading or a button in a dialog
 * (`styles.css`). The browser alone shows it there also to a player who has only
 * clicked: Safari often, and any browser when a dialog opens with the page.
 */
export function useLastInput(): void {
	useEffect(() => {
		const mark = ({ type }: Event) =>
			document.documentElement.toggleAttribute(
				"data-by-key",
				type === "keydown",
			);
		const inputs = ["keydown", "pointerdown"];
		for (const input of inputs) window.addEventListener(input, mark, true);
		return () => {
			for (const input of inputs) window.removeEventListener(input, mark, true);
		};
	}, []);
}
