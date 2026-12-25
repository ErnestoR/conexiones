import { isKids, type Puzzle, playablePuzzles, puzzleSchema } from "./schema";

/**
 * Every puzzle file in `puzzles/`, sorted by name, so by number.
 * `pnpm validate:puzzles` (part of `pnpm check`) guarantees the files parse.
 */
const files = import.meta.glob("../../puzzles/*.json", {
	eager: true,
	import: "default",
});

const playable: readonly Puzzle[] = playablePuzzles(
	Object.keys(files)
		.sort((a, b) => a.localeCompare(b))
		.map((path) => puzzleSchema.parse(files[path])),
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
