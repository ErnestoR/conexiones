import {
	useElementScrollRestoration,
	useLocation,
	useRouter,
} from "@tanstack/react-router";
import { type RefObject, useEffect, useLayoutEffect, useState } from "react";

/** One item per entry of the tab's history that has shown the archive (or was opened from it, which does no harm). Like the history, they outlive a reload. */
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

/**
 * Where the archive starts. When it opens, it scrolls to today's block, only as
 * far as needed; without one, because of the month or the filter, it stays at the
 * top. An entry of the history that has shown it before, reached with the back
 * button or by a reload, has the place where the player left it instead. (Without
 * the service worker, a reload of `/archivo` is redirected to `/archivo/`, which
 * makes a new entry, so it opens again.) After that the page is the player's:
 * another month, filter or day scrolls nothing.
 */
export function useArchiveScroll(today: RefObject<HTMLElement | null>): void {
	const router = useRouter();
	const { hash, state } = useLocation();
	const entry = state.__TSR_key ?? "";
	const [opening] = useState(() => !hash && !wasShown(entry));
	// A month or a filter makes a new entry, which is no opening either.
	useEffect(() => setShown(entry), [entry]);

	const left = useElementScrollRestoration({ getElement: () => window });
	const [place] = useState(left);
	useLayoutEffect(() => {
		const start = () => {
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
	}, [router, opening, place, today]);
}
