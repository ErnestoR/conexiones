import { useSyncExternalStore } from "react";
import { setting } from "./setting";

/** What happens after an error: docs/adr/0028. Nothing here sends it anywhere. */

/** Whether the page is telling the player that something went wrong (`TroubleNotice`). The page has one, and it is never saved. */
const told = setting<boolean>(
	() => false,
	() => {},
);

export const setTrouble = told.set;

/** False in the built page. */
export const useTrouble = () =>
	useSyncExternalStore(told.subscribe, told.get, () => false);

/** Where this site's own scripts are. */
const HERE = new URL(".", import.meta.url).href;
/** React has drawn it again, and all is well: the built page was not as it expected, which browser extensions do, or a render failed once (520). */
const REDRAWN = /React error #(4\d\d|520);/;

/**
 * Tells the player of an error that React does not see: after a tap, in a timer
 * or in a promise. The page is still there, but may have stopped halfway. Each
 * error is told once, so that one in a timer does not come back for ever, and
 * only if our own scripts were running: extensions have errors on every page.
 */
export function watchErrors(): () => void {
	const seen = new Set<string>();
	const tell = (error: unknown, where: string) => {
		const what = String(error);
		if (!where.includes(HERE) || REDRAWN.test(what) || seen.has(what)) return;
		seen.add(what);
		setTrouble(true);
	};
	const onError = ({ error, filename }: ErrorEvent) =>
		tell(error, filename + error?.stack);
	const onRejection = ({ reason }: PromiseRejectionEvent) =>
		tell(reason, String(reason?.stack));
	window.addEventListener("error", onError);
	window.addEventListener("unhandledrejection", onRejection);
	return () => {
		window.removeEventListener("error", onError);
		window.removeEventListener("unhandledrejection", onRejection);
	};
}

const FAILED_KEY = "conexiones:failed";

/** Loads the page again, and remembers in this tab what went wrong on it. */
export function reloadAfter(error: unknown): void {
	try {
		sessionStorage.setItem(FAILED_KEY, location.pathname + error);
	} catch {
		// It will look like the first time.
	}
	location.reload();
}

/** Whether loading the page again did not help. */
export function hasFailedBefore(error: unknown): boolean {
	try {
		return sessionStorage.getItem(FAILED_KEY) === location.pathname + error;
	} catch {
		return false;
	}
}

/** By the address alone: the router may be what is broken. */
export const isInKids = () =>
	typeof location !== "undefined" &&
	/^ninos(\/|$)/.test(location.pathname.slice(import.meta.env.BASE_URL.length));
