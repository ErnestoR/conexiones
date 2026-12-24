import { useEffect, useRef } from "react";

/**
 * When the puzzle on the page changes, the link or button that changed it can
 * go away with the old board, and the focus with it. It moves to the new
 * puzzle's heading, so that keyboards and screen readers go on from there.
 */
export function useHeadingFocus(shown: string | number | undefined): void {
	const before = useRef(shown);
	useEffect(() => {
		if (before.current === shown) return;
		before.current = shown;
		if (document.activeElement === document.body)
			document.querySelector<HTMLElement>("main h1")?.focus();
	}, [shown]);
}
