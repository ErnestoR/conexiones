import { RELEASE_FILE, type Release } from "./releases";
import { reloadGate } from "./reloadGate";
import { OFFLINE_PLAY } from "./switch";

/**
 * The script this page runs. Every other script is named, hash and all, in this
 * one, so its own name tells one release from another.
 */
const SCRIPT = new URL(import.meta.url).pathname;
const RELOADED_KEY = `conexiones:reloaded:${SCRIPT}`;

/** Whether it does: only once per script in a tab. When a reload brings back one that has done it, the same one or one of two that take turns, another would too. */
function reload(): boolean {
	try {
		if (sessionStorage.getItem(RELOADED_KEY) !== null) return false;
		sessionStorage.setItem(RELOADED_KEY, "");
	} catch {
		return false;
	}
	window.location.reload();
	return true;
}

const gate = reloadGate(reload);

/** `release.json` is tiny. */
const ASK_MS = 5000;

/**
 * For a page that lacks a file of its own release, and so has nothing to show
 * that a reload would take away: loads it again if there is a newer one. Asks
 * the site itself, because a first visit has no service worker yet. True when
 * the page is about to go.
 */
export async function reloadIfOld(): Promise<boolean> {
	const base = import.meta.env.BASE_URL;
	try {
		const response = await fetch(base + RELEASE_FILE, {
			cache: "no-store",
			signal: AbortSignal.timeout(ASK_MS),
		});
		const { files } = (await response.json()) as Release;
		return !(SCRIPT.slice(base.length) in files) && reload();
	} catch {
		// No network, or the dev server, which has no releases.
		return false;
	}
}

/** Keeps this page as it is, even when there is a newer release, until the returned function is called. */
export const holdReload = gate.hold;

/** Asks the service worker, once it is running, whether this page is out of date. */
async function askIfOld(): Promise<void> {
	try {
		const { active } = await navigator.serviceWorker.ready;
		const { port1, port2 } = new MessageChannel();
		port1.onmessage = gate.old;
		active?.postMessage({ script: SCRIPT }, [port2]);
	} catch {
		// It refuses: the page stays as it is, as without a worker.
	}
}

/** Installs the service worker and keeps the page on the newest release. Call it once, in the browser. */
export function startOffline(): void {
	if (!OFFLINE_PLAY || !import.meta.env.PROD || !navigator.serviceWorker)
		return;
	navigator.serviceWorker
		.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: "none" })
		.catch(() => {
			// No worker (a private window, no space left): the site works online, as before.
		});
	void askIfOld();
	// An installed app is often resumed, not loaded, so coming back counts as a launch.
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState !== "visible") return;
		gate.shown();
		void askIfOld();
	});
	for (const event of ["pointerdown", "keydown"])
		window.addEventListener(event, gate.touched, { capture: true });
}

let asked = false;

/**
 * Asks the browser not to clear the saved games when it runs out of space.
 * Browsers decide without a word, except Firefox, which asks the player: so
 * wait until there is progress to keep, and ask only once.
 */
export async function keepProgress(): Promise<void> {
	if (asked || !navigator.storage?.persist) return;
	asked = true;
	try {
		if (!(await navigator.storage.persisted()))
			await navigator.storage.persist();
	} catch {
		// Not allowed here: the games are saved all the same.
	}
}
