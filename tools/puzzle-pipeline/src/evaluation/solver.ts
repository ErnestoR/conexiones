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
 * The solver receives only the shuffled board. No categories, difficulties,
 * misdirection metadata, labels or architect conversation ever reach this
 * request; on a pictogram board it is told what players are told, that the
 * entries are pictograms known by their Spanish names.
 */
export function buildSolverRequest(input: {
	role: RoleConfig;
	prompt: LoadedPrompt;
	board: readonly string[];
	tiles?: TileKind;
}): StructuredRequest<SolverOutput> {
	const shown = displayBoard(input.board);
	const content = [
		input.tiles === "pictogram"
			? "Solve this Conexiones board. Every entry is a pictogram (an emoji glyph) that players know by its Spanish name; a group may rest on what the pictures show or on their names. Copy entries exactly as shown."
			: "Solve this Conexiones board. Copy entries exactly as shown.",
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
