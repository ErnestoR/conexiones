import type { Puzzle } from "~/data/schema";
import {
	loadGame,
	loadTutorialSeen,
	type Section,
	saveTutorialSeen,
} from "./storage";

/** Whether anything was played on this device: opening a puzzle saves it too, but without a guess or a tip. */
function played(puzzles: readonly Pick<Puzzle, "id">[]): boolean {
	return puzzles.some(({ id }) => {
		const saved = loadGame(id);
		return saved !== null && saved.guesses.length + saved.tips.length > 0;
	});
}

/**
 * Whether the tutorial opens by itself now: the first time that somebody opens
 * one of the section's puzzles, if they have played none. Asking answers it for
 * good, so it never opens twice, not even after a reload halfway. A device that
 * cannot remember it would open it on every visit, so there it never does.
 */
export function takeFirstVisit(
	section: Section,
	puzzles: readonly Pick<Puzzle, "id">[],
): boolean {
	if (loadTutorialSeen(section)) return false;
	saveTutorialSeen(section);
	return loadTutorialSeen(section) && !played(puzzles);
}
