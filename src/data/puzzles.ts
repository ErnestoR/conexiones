import { isKids, type PuzzleCard } from "./schema";

/**
 * The index: a card for every puzzle, by number. The build writes it
 * (`scripts/puzzle-plugin.ts`). What is in the puzzles is in `months.ts`.
 */
const index = Object.values(
	import.meta.glob<readonly PuzzleCard[]>("../assets/puzzles/index.json", {
		eager: true,
		import: "default",
	}),
).flat();

/** The ordinary puzzles: the ones of the home page, the archive and the streak. */
export const puzzles: readonly PuzzleCard[] = index.filter(
	(puzzle) => !isKids(puzzle),
);

export const kidsPuzzles: readonly PuzzleCard[] = index.filter(isKids);

const byId = new Map(index.map((puzzle) => [puzzle.id, puzzle]));

/** Any puzzle by its number, ordinary or for kids. */
export function puzzleOf(id: number): PuzzleCard | undefined {
	return byId.get(id);
}
