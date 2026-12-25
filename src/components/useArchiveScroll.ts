import {
	useElementScrollRestoration,
	useLocation,
	useRouter,
} from "@tanstack/react-router";
import { type RefObject, useLayoutEffect, useRef } from "react";

/** One item per entry of the tab's history that has shown the archive. Like the history, they outlive a reload. */
const SHOWN = "conexiones:archive-shown:";

function wasShown(entry: string): boolean {
	try {
		return sessionStorage.getItem(SHOWN + entry) !== null;
	} catch {
		return false;
	}
}

function setShown(entry: string): void {
	try {
		sessionStorage.setItem(SHOWN + entry, "");
	} catch {
		// Without storage, coming back to the archive counts as opening it.
	}
}

declare module "@tanstack/react-router" {
	interface HistoryState {
		/** The player changed what the archive shows, its month or its filter, and stays where they are. */
		inPlace?: boolean;
	}
}

/**
 * Where the archive starts. Each time it opens, also by its link while it is
 * open already, it scrolls to today's block, only as far as needed; without one,
 * because of the month or the filter, it stays at the top. After that the page is
 * the player's: another month or filter (`inPlace`) scrolls nothing. An entry of
 * the history that has shown the archive before, reached with the back button or
 * by a reload, has the place where the player left it. (Without the service
 * worker, a reload of `/archivo` is redirected to `/archivo/`, which makes a new
 * entry, so it opens again.)
 */
export function useArchiveScroll(today: RefObject<HTMLElement | null>): void {
	const router = useRouter();
	const { hash, state } = useLocation();
	const { __TSR_key: entry = "", inPlace } = state;
	// Only for the entry that the page starts with: the router restores the others.
	const left = useRef(
		useElementScrollRestoration({ getElement: () => window }),
	);
	useLayoutEffect(() => {
		const start = () => {
			const place = left.current;
			left.current = undefined;
			const opening = !hash && !inPlace && !wasShown(entry);
			setShown(entry);
			// The router has restored it already, but on a reload it does so while the page is only a placeholder.
			if (place) window.scrollTo(place.scrollX, place.scrollY);
			else if (opening) today.current?.scrollIntoView({ block: "nearest" });
		};
		const { location, resolvedLocation } = router.state;
		if (resolvedLocation?.state.__TSR_key === location.state.__TSR_key) {
			start();
			return;
		}
		// The router is still opening the page, and will scroll it to the top. This comes right after, before anything is painted.
		const stop = router.subscribe("onRendered", () => {
			stop();
			start();
		});
		return stop;
	}, [router, entry, hash, inPlace, today]);
}
