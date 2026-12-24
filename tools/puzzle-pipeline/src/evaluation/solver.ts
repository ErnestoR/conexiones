import type { RoleConfig } from "../config.js";
import type { LoadedPrompt } from "../prompts.js";
import type { StructuredRequest } from "../provider/types.js";
import type { TileKind } from "../schema/puzzle.js";
import { type SolverOutput, SolverOutputSchema } from "../schema/solver.js";

/** The board exactly as players see it: uppercase, accents kept (a glyph is unchanged). */
export function displayBoard(board: readonly string[]): string[] {
	return board.map((word) => word.toLocaleUpperCase("es-MX"));
}

/**
 * The solver receives the shuffled board and what players read above it: on a
 * pictogram board, that the entries are pictograms known by their Spanish
 * names; on a themed puzzle, the theme's name. No categories, difficulties,
 * misdirection metadata, labels, subject or architect conversation ever reach
 * this request.
 */
export function buildSolverRequest(input: {
	role: RoleConfig;
	prompt: LoadedPrompt;
	board: readonly string[];
	tiles?: TileKind;
	/** The theme's Spanish name; null when players see none, even if the puzzle has a subject. */
	theme?: string | null;
}): StructuredRequest<SolverOutput> {
	const shown = displayBoard(input.board);
	const content = [
		input.tiles === "pictogram"
			? "Solve this Conexiones board. Every entry is a pictogram (an emoji glyph) that players know by its Spanish name; a group may rest on what the pictures show or on their names. Copy entries exactly as shown."
			: "Solve this Conexiones board. Copy entries exactly as shown.",
		...(input.theme
			? [`Players see the puzzle's theme before they start: ${input.theme}.`]
			: []),
		"",
		...shown.map(
			(word, index) => `${String(index + 1).padStart(2, " ")}. ${word}`,
		),
	].join("\n");
	return {
		role: "solver",
		model: input.role.model,
		effort: input.role.effort,
		maxTokens: input.role.maxTokens,
		system: input.prompt.text,
		messages: [{ role: "user", content }],
		schema: SolverOutputSchema,
		schemaName: "conexiones_solver_report",
	};
}
