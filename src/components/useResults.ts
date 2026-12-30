import { useEffect } from "react";
import { fetchEarly } from "~/data/months";
import { monthFile, type PuzzleCard } from "~/data/schema";
import { type Month, monthOf, nextMonth } from "~/game/calendar";
import { isStarted, type Progress, progressOf } from "~/game/progress";
import { useResets } from "./reset";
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
	// When the player erases their progress, all of this is read again.
	useResets();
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
