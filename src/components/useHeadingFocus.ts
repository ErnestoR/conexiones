import { useEffect, useRef } from "react";

/**
 * When the puzzle on a page changes, or opens, the link or button that had the
 * focus can go away, and the focus with it. It moves to the puzzle's heading, so
 * that keyboards and screen readers go on from there. `usePageFocus` does the
 * same from one page to another.
 */
export function useHeadingFocus(shown: string | boolean | undefined): void {
	const before = useRef(shown);
	useEffect(() => {
		if (before.current === shown) return;
		before.current = shown;
		focusHeading();
	}, [shown]);
}

/** Unless the focus is somewhere already. */
export function focusHeading(options?: FocusOptions): void {
	const heading = document.querySelector<HTMLElement>("main h1");
	if (!heading || document.activeElement !== document.body) return;
	heading.tabIndex = -1;
	heading.focus(options);
}
