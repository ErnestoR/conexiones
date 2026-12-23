import type { RoleConfig } from "../config.js";
import type { LoadedPrompt } from "../prompts.js";
import type { ProviderMessage, StructuredRequest } from "../provider/types.js";
import {
	type ArchitectOutput,
	ArchitectOutputSchema,
} from "../schema/puzzle.js";

/** What the architect is told about already-published puzzles. */
export interface ArchitectContext {
	existingCategories: string[];
	overusedWords: string[];
}

/** One earlier attempt in the same conversation: the candidate (if any) and the feedback it earned. */
export interface PriorAttempt {
	candidate: ArchitectOutput | null;
	feedback: string;
}

export interface ArchitectRequestInput {
	role: RoleConfig;
	prompt: LoadedPrompt;
	context: ArchitectContext;
	priorAttempts: readonly PriorAttempt[];
	output: { language: string; difficulty: string };
}

function formatList(items: readonly string[], emptyText: string): string {
	if (items.length === 0) {
		return `- (${emptyText})`;
	}
	return items.map((item) => `- ${item}`).join("\n");
}

export function buildInitialTask(
	context: ArchitectContext,
	output: { language: string; difficulty: string },
): string {
	return [
		"Design one new Conexiones puzzle following your instructions.",
		"",
		"Output contract (the response schema enforces the shape; these rules complete it):",
		`- \`language\` is "${output.language}" and \`difficulty\` is "${output.difficulty}".`,
		"- `groups`: exactly four, in the order yellow, green, blue, purple, each with exactly four `words` and a distinct `category`.",
		"- `words`: the same 16 entries, shuffled so members of one group are not adjacent.",
		'- Store entries in natural casing with correct accents and ñ (for example "Lima", "árbol"); the game displays them in uppercase, so capitalization can never be a clue.',
		"- Two entries may never differ only by accents: the game compares words ignoring accents.",
		'- `misdirections[].type` must be one of: "near-miss" (three words with an obvious connection whose fourth member is missing or belongs elsewhere; include at least two), "false-group" (four words with a defensible connection that cannot be selected without breaking the solution; at least one), "ambiguous" (one entry per word that plausibly fits several categories; at least four), "reinterpretation" (a word that must be re-read through its spelling, pronunciation, grammar or an expression; at least one), "red-herring" (any other deliberate decoy).',
		"- Every word listed in `misdirections` must be one of the 16 entries.",
		"- `validation.uniqueWords` is 16 and `validation.editorialNotes` is written in Spanish.",
		"",
		"Categories already used in published puzzles (do not repeat them or close variants):",
		formatList(context.existingCategories, "none yet"),
		"",
		"Words already used in two or more published puzzles (do not use them):",
		formatList(context.overusedWords, "none yet"),
	].join("\n");
}

/**
 * Builds the architect conversation. Retries continue the same conversation:
 * each prior candidate is replayed as an assistant turn followed by the
 * editorial feedback, so the cached system prompt and task prefix are reused.
 */
export function buildArchitectRequest(
	input: ArchitectRequestInput,
): StructuredRequest<ArchitectOutput> {
	const messages: ProviderMessage[] = [
		{ role: "user", content: buildInitialTask(input.context, input.output) },
	];
	for (const prior of input.priorAttempts) {
		if (prior.candidate) {
			messages.push({
				role: "assistant",
				content: JSON.stringify(prior.candidate, null, 2),
			});
		}
		messages.push({ role: "user", content: prior.feedback });
	}
	return {
		role: "architect",
		model: input.role.model,
		effort: input.role.effort,
		maxTokens: input.role.maxTokens,
		system: input.prompt.text,
		messages,
		schema: ArchitectOutputSchema,
		schemaName: "conexiones_puzzle",
	};
}
