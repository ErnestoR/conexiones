import { type Puzzle, playablePuzzles, puzzleSchema } from "./schema";

/**
 * Every puzzle in `puzzles/*.json`, sorted by file name. The daily puzzle
 * cycles through this list by index, so the order is the file order.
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
