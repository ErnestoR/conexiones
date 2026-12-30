import { loadSoundOn, saveSoundOn } from "~/game/storage";
import { setting } from "./setting";
import { openWinSound, type WinSound } from "./winSound";

/**
 * The sound setting and the win sound that is playing. The page has one of
 * each, which the menu, the game and its end screen share.
 */

const soundOn = setting(loadSoundOn, saveSoundOn);
let winSound: WinSound | undefined;

export const isSoundOn = soundOn.get;
export const useSoundOn = soundOn.use;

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
	const on = !isSoundOn();
	soundOn.set(on);
	if (!on) {
		stopWinSound();
		return;
	}
	readyWinSound();
	playWinSound();
}
