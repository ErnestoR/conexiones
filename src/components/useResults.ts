import { useEffect, useState } from "react";
import { fetchEarly } from "~/data/months";
import { monthFile, type PuzzleCard } from "~/data/schema";
import { type Month, monthOf, nextMonth } from "~/game/calendar";
import { isStarted, type Progress, progressOf } from "~/game/progress";
import { type MonthWait, useMonth } from "./useMonth";

export interface Results {
	/** Undefined when something was played, and the puzzle that tells how it went is not here. */
	progressOf: (card: PuzzleCard) => Progress | undefined;
	/** The wait for those puzzles; null when none is missing. */
	missing: MonthWait | null;
}

/**
 * The results of a month, `cards` being all the puzzles of a section. Only what
 * was played needs what is in the puzzles, but the page asks for that in any
 * case, because the player may open one.
 */
export function useResults(
	cards: readonly PuzzleCard[],
	month: Month,
	kids = false,
): Results {
	const fileOf = (month: Month) =>
		monthFile({ audience: kids ? "kids" : undefined, date: month });
	const playedIn = (month: Month) =>
		cards.some(({ id, date }) => monthOf(date) === month && isStarted(id));

	const needed = playedIn(month);
	const wait = useMonth(fileOf(month), needed);
	const { puzzles } = wait;
	const arrived = puzzles !== undefined;

	// Where the buttons of the calendar go, so that their results are there at once.
	const [before, after] = [nextMonth(month, -1), nextMonth(month)].map(
		(near) => (playedIn(near) ? fileOf(near) : undefined),
	);
	useEffect(() => {
		if (!arrived) return;
		for (const file of [before, after]) if (file) void fetchEarly(file);
	}, [arrived, before, after]);

	const progress = new Map(
		cards
			.filter(({ date }) => monthOf(date) === month)
			.map(({ id }) => {
				if (!isStarted(id)) return [id, "none"] as const;
				const puzzle = puzzles?.get(id);
				return [id, puzzle && progressOf(puzzle)] as const;
			}),
	);
	return {
		progressOf: ({ id }) => progress.get(id),
		missing: needed && !arrived ? wait : null,
	};
}

/** Whether a page of results that opens has to wait. One that is open already never goes away for another month: what is not known yet says so. */
export function useOpening({ missing }: Results): boolean {
	const waits = missing?.failures === 0;
	const [opening, setOpening] = useState(true);
	if (opening && !waits) setOpening(false);
	return opening && waits;
}
