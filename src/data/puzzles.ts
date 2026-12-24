import { type Puzzle, playablePuzzles, puzzleSchema } from "./schema";

/**
 * Every puzzle file in `puzzles/`, sorted by name: the archive's order.
 * `pnpm validate:puzzles` (part of `pnpm check`) guarantees the files parse.
 */
const files = import.meta.glob("../../puzzles/*.json", {
	eager: true,
	import: "default",
});

export const puzzles: readonly Puzzle[] = playablePuzzles(
	Object.keys(files)
		.sort((a, b) => a.localeCompare(b))
		.map((path) => puzzleSchema.parse(files[path])),
);

const byId = new Map(puzzles.map((puzzle) => [puzzle.id, puzzle]));

export function puzzleOf(id: number): Puzzle | undefined {
	return byId.get(id);
}
