import type { JudgeMode, RoleConfig } from "../config.js";
import type { LoadedPrompt } from "../prompts.js";
import type { StructuredRequest } from "../provider/types.js";
import { type JudgeOutput, JudgeOutputSchema } from "../schema/judge.js";
import type { ArchitectOutput, DifficultyTier } from "../schema/puzzle.js";
import type { SolverOutput } from "../schema/solver.js";
import type { ReconciliationResult } from "./reconcile.js";
import { displayBoard } from "./solver.js";

/** The judge is an extra paid call; by default it runs only when the solver left doubt. */
export function shouldInvokeJudge(
	mode: JudgeMode,
	reconciliation: ReconciliationResult,
): boolean {
	switch (mode) {
		case "always":
			return true;
		case "never":
			return false;
		case "on-uncertainty":
			return (
				reconciliation.status !== "exact" ||
				reconciliation.linguisticFlags.length > 0
			);
	}
}

export function buildJudgeRequest(input: {
	role: RoleConfig;
	prompt: LoadedPrompt;
	tier: DifficultyTier;
	/** The tier addendum the architect received, quoted so the judge scores against the same bar. */
	difficultyPrompt: LoadedPrompt;
	/** The tiles addendum of a pictogram run, quoted for the same reason; null on a text run. */
	tilesPrompt?: LoadedPrompt | null;
	candidate: ArchitectOutput;
	board: readonly string[];
	solver: SolverOutput;
	reconciliation: ReconciliationResult;
}): StructuredRequest<JudgeOutput> {
	const intended = {
		groups: input.candidate.groups,
		...(input.candidate.labels ? { labels: input.candidate.labels } : {}),
		misdirections: input.candidate.misdirections,
		designerNotes: input.candidate.validation.editorialNotes,
	};
	const reconciliationSummary = {
		status: input.reconciliation.status,
		matchedGroups: input.reconciliation.matchedGroups.map(
			(group) => group.difficulty,
		),
		missedGroups: input.reconciliation.missedGroups.map(
			(group) => group.difficulty,
		),
		alternativeSolutions: input.reconciliation.alternativeSolutions.map(
			(alternative) => ({
				source: alternative.source,
				groups: alternative.groups,
				explanation: alternative.explanation,
			}),
		),
		linguisticFlags: input.reconciliation.linguisticFlags,
		tierWarnings: input.reconciliation.warnings,
	};
	const content = [
		"## Difficulty tier",
		`Commissioned tier: ${input.tier}. The tier brief the designer received, which sets the bar for misdirection and progression:`,
		"",
		input.difficultyPrompt.text,
		"",
		...(input.tilesPrompt
			? [
					"## Tiles",
					"The tiles are pictograms. The designer also received this brief, and `labels` below are the Spanish names players see only after the game:",
					"",
					input.tilesPrompt.text,
					"",
				]
			: []),
		"## Board as shown to players",
		displayBoard(input.board).join(", "),
		"",
		"## Intended solution (designer)",
		JSON.stringify(intended, null, 2),
		"",
		"## Blind solver findings",
		JSON.stringify(input.solver, null, 2),
		"",
		"## Programmatic reconciliation",
		JSON.stringify(reconciliationSummary, null, 2),
		"",
		"Judge the puzzle according to your instructions.",
	].join("\n");
	return {
		role: "judge",
		model: input.role.model,
		effort: input.role.effort,
		maxTokens: input.role.maxTokens,
		system: input.prompt.text,
		messages: [{ role: "user", content }],
		schema: JudgeOutputSchema,
		schemaName: "conexiones_editorial_verdict",
	};
}
