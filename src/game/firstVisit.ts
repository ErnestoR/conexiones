import type { PuzzleCard } from "~/data/schema";
import { isStarted } from "./progress";
import { loadTutorialSeen, type Section, saveTutorialSeen } from "./storage";

/**
 * Whether the tutorial opens by itself now: the first time that somebody opens
 * one of the section's puzzles, if they have played none. Asking answers it for
 * good, so it never opens twice, not even after a reload halfway. A device that
 * cannot remember it would open it on every visit, so there it never does.
 */
export function takeFirstVisit(
	section: Section,
	puzzles: readonly Pick<PuzzleCard, "id">[],
): boolean {
	if (loadTutorialSeen(section)) return false;
	saveTutorialSeen(section);
	return loadTutorialSeen(section) && !puzzles.some(({ id }) => isStarted(id));
}
