import type { RoleConfig } from "../config.js";
import type { LoadedPrompt } from "../prompts.js";
import type { ProviderMessage, StructuredRequest } from "../provider/types.js";
import { type ClueOutput, ClueOutputSchema } from "../schema/clues.js";
import type { Difficulty, Puzzle } from "../schema/puzzle.js";

/** A group to write a clue for. With `feedback` its present clue was turned down, and that is why. */
export interface ClueOrder {
	difficulty: Difficulty;
	feedback?: string;
}

/** What the player calls an entry: the word, or the glyph and its name. */
function entryNames(puzzle: Puzzle, words: readonly string[]): string {
	return words
		.map((word) =>
			puzzle.labels?.[word] ? `${word} ${puzzle.labels[word]}` : word,
		)
		.join(", ");
}

function describeOrder(puzzle: Puzzle, order: ClueOrder): string[] {
	const current = puzzle.groups.find(
		(group) => group.difficulty === order.difficulty,
	)?.clue;
	if (!order.feedback) {
		return [`- ${order.difficulty}`];
	}
	return [
		`- ${order.difficulty}. The editor turned down its present clue, "${current ?? ""}", and wants a new one that solves this: ${order.feedback}`,
	];
}

/** The whole puzzle, solution included: the writer has to know what each group is and what it is not. */
export function clueTask(
	puzzle: Puzzle,
	orders: readonly ClueOrder[],
	themeName: string | null,
): string {
	const kept = puzzle.groups.filter(
		(group) =>
			group.clue &&
			!orders.some((order) => order.difficulty === group.difficulty),
	);
	return [
		"Write the clue of each of these groups:",
		...orders.flatMap((order) => describeOrder(puzzle, order)),
		"",
		puzzle.tiles === "pictogram"
			? "## Board (pictures; their names, given here after each one, are not shown to players)"
			: "## Board",
		entryNames(puzzle, puzzle.words),
		...(themeName
			? ["", "## Theme, which players see before they start", themeName]
			: []),
		"",
		"## Solution",
		...puzzle.groups.flatMap((group) => [
			`### ${group.difficulty}: "${group.category}"`,
			`Entries: ${entryNames(puzzle, group.words)}`,
			`Why: ${group.explanation}`,
			"",
		]),
		"## Decoys on this board, which no clue may feed",
		...puzzle.misdirections
			.filter(({ words }) => words.length > 1)
			.map(
				({ apparentCategory, words }) =>
					`- ${apparentCategory}: ${entryNames(puzzle, words)}`,
			),
		...(kept.length > 0
			? [
					"",
					"## Clues that stay (do not start like them)",
					...kept.map((group) => `- ${group.difficulty}: ${group.clue}`),
				]
			: []),
	].join("\n");
}

export function buildCluesRequest(input: {
	role: RoleConfig;
	prompt: LoadedPrompt;
	messages: readonly ProviderMessage[];
}): StructuredRequest<ClueOutput> {
	return {
		role: "clues",
		model: input.role.model,
		effort: input.role.effort,
		maxTokens: input.role.maxTokens,
		system: input.prompt.text,
		messages: [...input.messages],
		schema: ClueOutputSchema,
		schemaName: "conexiones_clues",
	};
}

/** Names every rule a clue broke and asks for those clues only; the others are already kept. */
export function buildClueFeedback(
	rejected: readonly {
		difficulty: Difficulty;
		clue: string;
		issues: string[];
	}[],
): string {
	return [
		"These clues were turned down. Everything else you wrote is kept.",
		"",
		...rejected.map(
			({ difficulty, clue, issues }) =>
				`- ${difficulty}: the clue "${clue}" ${issues.join("; it also ")}.`,
		),
		"",
		`Return new clues for ${rejected.map(({ difficulty }) => difficulty).join(", ")} only. Look for another angle instead of swapping one word for a synonym.`,
	].join("\n");
}
