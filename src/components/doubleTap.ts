import { TIP_GUARD_MS } from "./motion";

/** How many parts `TIP_GUARD_MS` is counted in. */
const TICKS = 6;

/**
 * Runs `then` when a second tap can no longer be part of a double tap. Counted
 * in ticks, not by a clock: a tap that waits while the page is frozen is
 * handled before the ticks go on. Its own time says nothing, because Safari
 * gives it the one at which it is handled. Returns what calls it off.
 */
export function afterDoubleTap(then: () => void): () => void {
	let ticks = 0;
	const guard = setInterval(() => {
		ticks += 1;
		if (ticks < TICKS) return;
		clearInterval(guard);
		then();
	}, TIP_GUARD_MS / TICKS);
	return () => clearInterval(guard);
}
