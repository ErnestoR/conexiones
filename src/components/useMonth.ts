import { useEffect, useState } from "react";
import { type Contents, fetchEarly, loadMonth, monthNow } from "~/data/months";
import { type MonthFile, monthFile, type PuzzleCard } from "~/data/schema";
import { currentDate } from "~/game/daily";
import { reloadIfOld } from "~/offline/page";

/** How a page waits for the puzzles of a month. */
export interface MonthWait {
	/** Undefined until they arrive. */
	puzzles: Contents | undefined;
	/** How many times they did not. */
	failures: number;
	/** They are on their way. */
	coming: boolean;
	retry: () => void;
}

/**
 * The puzzles of a file. When they do not arrive, a page that is out of date
 * loads again, since a later deploy may have removed the file; any other one
 * says so. A page that can do without them (`needed`) does neither.
 */
export function useMonth(file: MonthFile, needed = true): MonthWait {
	const [wait, setWait] = useState({ file, failures: 0, coming: true });
	// Another file starts over.
	const now = wait.file === file ? wait : { file, failures: 0, coming: true };
	const puzzles = monthNow(file);
	const { failures, coming } = now;
	const asks = puzzles === undefined && coming;
	useEffect(() => {
		if (!asks) return;
		if (!needed) {
			void fetchEarly(file);
			return;
		}
		let on = true;
		const settle = (failures: number) => {
			if (on) setWait({ file, failures, coming: false });
		};
		loadMonth(file).then(
			() => settle(failures),
			async () => {
				if (!(await reloadIfOld())) settle(failures + 1);
			},
		);
		return () => {
			on = false;
		};
	}, [file, needed, asks, failures]);
	return {
		puzzles,
		failures,
		coming: asks,
		retry: () => setWait({ file, failures, coming: true }),
	};
}

/** The night that a month ends, the page has the next one's puzzles before they open: once it has today's, it asks for tomorrow's. */
export function useTomorrow(cards: readonly PuzzleCard[], today: number): void {
	const [now, next] = [today, today + 1].map((day) => {
		const date = currentDate(cards, day);
		const card = cards.find((card) => card.date === date);
		return card && monthFile(card);
	});
	useEffect(() => {
		if (next && next !== now)
			void (now ? fetchEarly(now) : Promise.resolve()).then(() =>
				fetchEarly(next),
			);
	}, [now, next]);
}
