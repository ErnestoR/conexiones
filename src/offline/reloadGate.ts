/**
 * Lets a page that runs an old release reload into the new one, but never under
 * the player's hands: only while they have not touched it since it came into
 * view, and not while something on it would be lost.
 */
export function reloadGate(reload: () => void) {
	let old = false;
	let touched = false;
	let holds = 0;
	const settle = () => {
		if (old && !touched && holds === 0) reload();
	};
	return {
		/** The page came into view. */
		shown() {
			touched = false;
			settle();
		},
		touched() {
			touched = true;
		},
		/** There is a newer release than the one this page runs. */
		old() {
			old = true;
			settle();
		},
		/** Keeps the page as it is until the returned function is called. */
		hold(): () => void {
			holds += 1;
			return () => {
				holds -= 1;
				settle();
			};
		},
	};
}
