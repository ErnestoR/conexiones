import { useSyncExternalStore } from "react";
import { loadSoundOn, saveSoundOn } from "~/game/storage";
import { openWinSound, type WinSound } from "./winSound";

/**
 * The sound setting and the win sound that is playing. The page has one of
 * each, which the top bar, the game and its end screen share.
 */

/** Undefined until somebody asks: what is saved can only be read in the browser. */
let on: boolean | undefined;
let winSound: WinSound | undefined;
const listeners = new Set<() => void>();

export function isSoundOn(): boolean {
	on ??= loadSoundOn();
	return on;
}

function tellListeners(): void {
	for (const listener of listeners) listener();
}

// Another open tab has saved something, maybe this: read it again. There is no window while the site is built.
if (typeof window !== "undefined")
	window.addEventListener("storage", () => {
		on = undefined;
		tellListeners();
	});

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Null in the built page, which is the same for everybody, until React has taken it over. */
export function useSoundOn(): boolean | null {
	return useSyncExternalStore(subscribe, isSoundOn, () => null);
}

/** Readies a fresh win sound, silencing the one before. Only inside a tap (see `openWinSound`). */
export function readyWinSound(): void {
	stopWinSound();
	winSound = openWinSound();
}

export function playWinSound(): void {
	winSound?.play();
}

export function stopWinSound(): void {
	winSound?.stop();
}

/** Only inside a tap: turning the sound on plays it, so the player hears what they get. */
export function toggleSound(): void {
	on = !isSoundOn();
	saveSoundOn(on);
	tellListeners();
	if (!on) {
		stopWinSound();
		return;
	}
	readyWinSound();
	playWinSound();
}
