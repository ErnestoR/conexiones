import { isKids, type Puzzle } from "~/data/schema";

/** What the texts around the board call its entries. */
export function entryName(
	puzzle: Pick<Puzzle, "audience" | "tiles">,
): "palabras" | "pictogramas" | "dibujos" {
	if (puzzle.tiles === "text") return "palabras";
	return isKids(puzzle) ? "dibujos" : "pictogramas";
}
