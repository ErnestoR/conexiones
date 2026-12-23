import type { RoleConfig } from "../config.js";
import type { LoadedPrompt } from "../prompts.js";
import type { StructuredRequest } from "../provider/types.js";
import { type SolverOutput, SolverOutputSchema } from "../schema/solver.js";

/** The board exactly as players see it: uppercase, accents kept. */
export function displayBoard(board: readonly string[]): string[] {
	return board.map((word) => word.toLocaleUpperCase("es-MX"));
}

/**
 * The solver receives only the shuffled board. No categories, difficulties,
 * misdirection metadata or architect conversation ever reach this request.
 */
export function buildSolverRequest(input: {
	role: RoleConfig;
	prompt: LoadedPrompt;
	board: readonly string[];
}): StructuredRequest<SolverOutput> {
	const shown = displayBoard(input.board);
	const content = [
		"Solve this Conexiones board. Copy entries exactly as shown.",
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
