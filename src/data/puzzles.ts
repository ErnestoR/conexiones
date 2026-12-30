import { isKids, type Puzzle, playablePuzzles } from "./schema";

/**
 * Every puzzle file in `puzzles/`, sorted by name, so by number. The build has
 * checked each one (`scripts/puzzle-plugin.ts`), so the game does not.
 */
const files = import.meta.glob<Puzzle>("../../puzzles/*.json", {
	eager: true,
	import: "default",
});

const playable = playablePuzzles(
	Object.entries(files)
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([, puzzle]) => puzzle),
);

/** The ordinary puzzles: the ones of the home page, the archive and the streak. */
export const puzzles: readonly Puzzle[] = playable.filter(
	(puzzle) => !isKids(puzzle),
);

export const kidsPuzzles: readonly Puzzle[] = playable.filter(isKids);

const byId = new Map(playable.map((puzzle) => [puzzle.id, puzzle]));

/** Any puzzle by its number, ordinary or for kids. */
export function puzzleOf(id: number): Puzzle | undefined {
	return byId.get(id);
}
