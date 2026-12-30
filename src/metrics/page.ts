import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { quietly } from "~/components/quietly";
import { setting } from "~/components/setting";
import type { Puzzle } from "~/data/schema";
import type { GameState } from "~/game/engine";
import { SITE_URL } from "~/game/share";
import { isFromNewer } from "~/game/storage";
import {
	type Count,
	countUrl,
	finishCounts,
	pageCount,
	startCounts,
} from "./counts";

/** How long the page has been loaded before it counts anything, so that its first board comes first. */
export const FIRST_COUNT_MS = 1000;
/** A page counts again after this long in an app that stays open. GoatCounter's own visits last as long. */
export const VISIT_MS = 8 * 60 * 60 * 1000;

/** GoatCounter's own key and value for a browser that is left out, for the whole origin. */
const LEFT_OUT_KEY = "skipgc";
const LEFT_OUT = "t";
/** GoatCounter's own link for it, which its settings page has too. */
const TOGGLE_HASH = "#toggle-goatcounter";

/** Whether this device counts, which it does until somebody says otherwise. */
export function isCounted(): boolean {
	try {
		return localStorage.getItem(LEFT_OUT_KEY) !== LEFT_OUT;
	} catch {
		return true;
	}
}

/** What the switch shows. It follows `#toggle-goatcounter` and the other tabs. */
const shown = setting(isCounted, () => {});
/** Only in what the browser draws, not in the built page. */
export const useCounted = shown.use;

export function setCounted(counted: boolean): void {
	try {
		if (counted) localStorage.removeItem(LEFT_OUT_KEY);
		else localStorage.setItem(LEFT_OUT_KEY, LEFT_OUT);
	} catch {
		// Nothing can be kept here: it goes on counting, and the switch says so.
	}
	shown.set(isCounted());
}

/** Only the published site counts: not a development server, a preview, a test, a copy of the repo, another site at the same origin or somebody's page with this one in a frame. Nor a browser that a script drives, wherever it goes. */
function isPublished(): boolean {
	// The home page can also be at the address without the last slash.
	const address = `${location.origin}${location.pathname}/`;
	return (
		address.startsWith(SITE_URL) &&
		window.top === window.self &&
		!navigator.webdriver
	);
}

/** Sends a count, without cookies, and forgets it. Without a network, or with an ad blocker, it is lost: the game never knows, and nobody tries again. */
async function send(count: Count): Promise<void> {
	try {
		await fetch(countUrl(count), {
			method: "POST",
			mode: "no-cors",
			credentials: "omit",
			// Also when the player leaves the page in this moment.
			keepalive: true,
		});
	} catch {
		// Lost.
	}
}

function sendAll(counts: readonly Count[]): void {
	if (isPublished() && isCounted())
		for (const count of counts) void send(count);
}

/** Call it at the first guess on a puzzle. One that a newer version of the game saved was counted there. */
export function countStart(puzzle: Puzzle): void {
	if (isFromNewer(puzzle.id)) return;
	quietly(() => sendAll(startCounts(puzzle)));
}

/** Call it when a game ends, once. */
export function countFinish(game: GameState): void {
	quietly(() => sendAll(finishCounts(game)));
}

/** Opening the site at `#toggle-goatcounter` leaves this browser out, or takes it back in, and says which. */
function toggleByLink(): void {
	if (location.hash !== TOGGLE_HASH) return;
	setCounted(!isCounted());
	// The page can reload by itself, for a new release, and that must not undo it.
	history.replaceState(history.state, "", location.pathname + location.search);
	alert(
		isCounted()
			? "Este dispositivo cuenta en las estadísticas."
			: "Este dispositivo ya no cuenta en las estadísticas.",
	);
}

/** Counts the visits to the pages, also when the player goes from one to another or comes back to an app that was open. Call it once, in the root. */
export function useVisits(): void {
	const router = useRouter();
	useEffect(() => {
		/** When each page was last counted. */
		const counted = new Map<Count, number>();
		let ready = false;
		const look = () => {
			if (!ready || document.visibilityState !== "visible") return;
			// The address is the next page's and the matches are still the last one's. `onResolved` comes after it.
			if (router.state.isLoading) return;
			const match = router.state.matches.at(-1);
			const page = match?.status === "success" && pageCount(match.routeId);
			// One that is left out can be taken back in while the page is open, and then this visit counts.
			if (!page || !isCounted()) return;
			const last = counted.get(page) ?? Number.NEGATIVE_INFINITY;
			if (Date.now() - last < VISIT_MS) return;
			counted.set(page, Date.now());
			sendAll([page]);
		};
		/** The router waits for it too, and nothing may stop the router. */
		const visit = () => quietly(look);
		let timer: ReturnType<typeof setTimeout>;
		const loaded = () => {
			timer = setTimeout(() => {
				ready = true;
				visit();
			}, FIRST_COUNT_MS);
		};
		toggleByLink();
		if (document.readyState === "complete") loaded();
		else window.addEventListener("load", loaded, { once: true });
		const stop = router.subscribe("onResolved", () => {
			toggleByLink();
			visit();
		});
		document.addEventListener("visibilitychange", visit);
		return () => {
			clearTimeout(timer);
			window.removeEventListener("load", loaded);
			stop();
			document.removeEventListener("visibilitychange", visit);
		};
	}, [router]);
}
