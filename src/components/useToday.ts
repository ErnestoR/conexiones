import { useEffect, useState } from "react";
import { dayNumber, untilMidnight } from "~/game/daily";

/** A sleeping device pauses timers without hiding the page, so the date is read again at least this often. */
const CHECK_MS = 30_000;

function onVisible(run: () => void): () => void {
	const check = () => {
		if (document.visibilityState === "visible") run();
	};
	document.addEventListener("visibilitychange", check);
	return () => document.removeEventListener("visibilitychange", check);
}

/** The number of the local day. It changes at midnight, with the page open, and when the page comes back into view: an installed app can stay open for days. */
export function useToday(): number {
	const [today, setToday] = useState(() => dayNumber());
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout>;
		const update = () => {
			setToday(dayNumber());
			clearTimeout(timer);
			timer = setTimeout(update, Math.min(untilMidnight(), CHECK_MS));
		};
		update();
		const stop = onVisible(update);
		return () => {
			clearTimeout(timer);
			stop();
		};
	}, []);
	return today;
}

/**
 * The day whose puzzles are on the table. Unlike `useToday` it does not change
 * at midnight under the player's hands: it catches up when the page comes back
 * into view, or when `catchUp` is called.
 */
export function useDayInPlay(): { day: number; catchUp: () => void } {
	const [day, setDay] = useState(() => dayNumber());
	useEffect(() => onVisible(() => setDay(dayNumber())), []);
	return { day, catchUp: () => setDay(dayNumber()) };
}
