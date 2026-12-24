import { useEffect, useState } from "react";
import { dayNumber } from "~/game/daily";

/**
 * The number of the local day, brought up to date whenever the page comes back
 * into view: an installed app can stay open for days without loading again. It
 * does not change at midnight under a player's hands.
 */
export function useToday(): number {
	const [day, setDay] = useState(() => dayNumber());
	useEffect(() => {
		const update = () => {
			if (document.visibilityState === "visible") setDay(dayNumber());
		};
		document.addEventListener("visibilitychange", update);
		return () => document.removeEventListener("visibilitychange", update);
	}, []);
	return day;
}
