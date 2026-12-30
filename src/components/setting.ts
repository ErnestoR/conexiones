import { useSyncExternalStore } from "react";

/** The page is in sight again: another tab, or the device, can have changed what it shows. Not every browser tells a page that was asleep. */
const RETURNS = ["pageshow", "visibilitychange"];

export function onReturn(run: () => void): void {
	for (const event of RETURNS) window.addEventListener(event, run);
}

/**
 * Something saved on the device that the page has one of, whoever shows it. When
 * another open tab changes it, this one follows. What cannot be saved lasts as
 * long as the page.
 */
export function setting<T>(load: () => T, save: (value: T) => void) {
	/** Undefined until somebody asks: what is saved can only be read in the browser. */
	let value: T | undefined;
	/** What was last found on the device. */
	let saved: T | undefined;
	const listeners = new Set<() => void>();

	const get = (): T => {
		if (value === undefined) value = saved = load();
		return value;
	};
	const tell = () => {
		for (const listener of listeners) listener();
	};
	const subscribe = (listener: () => void) => {
		listeners.add(listener);
		return () => listeners.delete(listener);
	};
	const follow = () => {
		if (value === undefined) return;
		const now = load();
		if (now === saved) return;
		value = saved = now;
		tell();
	};
	// There is no window while the site is built.
	if (typeof window !== "undefined") {
		window.addEventListener("storage", follow);
		onReturn(follow);
	}

	return {
		get,
		set: (next: T) => {
			value = next;
			save(next);
			saved = load();
			tell();
		},
		subscribe,
		/** Only in what the browser draws, not in the built page. */
		use: (): T => useSyncExternalStore(subscribe, get),
	};
}
