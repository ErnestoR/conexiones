import { useEffect } from "react";

/**
 * Marks the page while the last thing used was the keyboard, for the ring of a
 * heading (`styles.css`). The page itself gives a heading the focus, and Safari
 * then shows the ring also to a player who has only clicked.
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
