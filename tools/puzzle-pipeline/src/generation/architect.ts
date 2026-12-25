import type { Commission } from "../commission.js";
import type { MisdirectionExpectations, RoleConfig } from "../config.js";
import { normalizeWord } from "../game.js";
import type { LoadedPrompt } from "../prompts.js";
import type { ProviderMessage, StructuredRequest } from "../provider/types.js";
import {
	type ArchitectOutput,
	type Audience,
	architectOutputSchema,
	type DifficultyTier,
	type TileKind,
} from "../schema/puzzle.js";
import type { UsedContent } from "../validation/repeats.js";

/** One earlier attempt in the same conversation: the candidate (if any) and the feedback it earned. */
export interface PriorAttempt {
	candidate: ArchitectOutput | null;
	feedback: string;
}

export interface ArchitectOutputSpec {
	language: string;
	difficulty: DifficultyTier;
	tiles: TileKind;
	/** Whom the puzzle is for; absent on an ordinary one. */
	audience?: Audience | undefined;
}

export interface ArchitectRequestInput {
	role: RoleConfig;
	prompt: LoadedPrompt;
	/** Tier addendum, appended to the brief as the second part of the system prompt. */
	difficultyPrompt: LoadedPrompt;
	/** Tiles addendum, appended after the tier's on a pictogram run; null on a text run. */
	tilesPrompt?: LoadedPrompt | null;
	/** Subject addendum, appended last on a run with a commission; null otherwise. */
	subjectPrompt?: LoadedPrompt | null;
	/** What the puzzle is about; null when it can be about anything. */
	commission?: Commission | null;
	used: UsedContent;
	/** From `reuseLimit`: infinite on a themed pictogram puzzle. */
	maxReusedWords: number;
	/** The worlds that the groups start from (see `startingWorlds`); empty on an ordinary puzzle or one about a subject. */
	worlds?: readonly string[];
	priorAttempts: readonly PriorAttempt[];
	output: ArchitectOutputSpec;
	misdirection: MisdirectionExpectations;
}

function formatList(items: readonly string[], emptyText: string): string {
	if (items.length === 0) {
		return `- (${emptyText})`;
	}
	return items.map((item) => `- ${item}`).join("\n");
}

/** The brief, the tier addendum, then the tiles and subject addenda when there are; a later part wins where they differ. */
export function architectSystemPrompt(
	prompt: LoadedPrompt,
	difficultyPrompt: LoadedPrompt,
	tilesPrompt: LoadedPrompt | null = null,
	subjectPrompt: LoadedPrompt | null = null,
): string {
	return [prompt, difficultyPrompt, tilesPrompt, subjectPrompt]
		.filter((part): part is LoadedPrompt => part !== null)
		.map((part) => part.text)
		.join("\n\n");
}

/** `at least 2 near-miss, 1 false-group, 4 ambiguous and 1 reinterpretation; ...` from the tier's expectations. */
export function describeMisdirectionMinimums(
	expectations: MisdirectionExpectations,
): string {
	const kinds: [string, number][] = [
		["near-miss", expectations.nearMiss],
		["false-group", expectations.falseGroup],
		["ambiguous", expectations.ambiguous],
		["reinterpretation", expectations.reinterpretation],
	];
	const required = kinds
		.filter(([, count]) => count > 0)
		.map(([kind, count]) => `${count} ${kind}`);
	const optional = kinds
		.filter(([, count]) => count === 0)
		.map(([kind]) => kind);
	if (required.length === 0 && expectations.crossGroup === 0) {
		return "none; at most one entry may seem to fit a second group";
	}
	const parts: string[] = [];
	if (required.length > 0) {
		parts.push(`at least ${required.join(", ")}`);
	}
	if (optional.length > 0) {
		parts.push(`${optional.join(" and ")} optional`);
	}
	if (expectations.crossGroup > 0) {
		parts.push(
			`at least ${expectations.crossGroup} decoy${expectations.crossGroup === 1 ? "" : "s"} whose words span two or more intended groups`,
		);
	}
	return parts.join("; ");
}

/** Every used entry once, in alphabetical order on one line: `aguja, ajo, ...` or `🏰 castillo, 👑 corona, ...`. */
function formatUsedEntries({ entries }: UsedContent): string {
	const byKey = new Map(
		entries.map(({ entry, label }) => [
			normalizeWord(entry),
			label ? `${entry} ${label}` : entry,
		]),
	);
	return (
		[...byKey.values()].sort((a, b) => a.localeCompare(b, "es")).join(", ") ||
		"(none yet)"
	);
}

/** The subject, and what players already know about it when they start. */
export function describeSubject({ subject, theme }: Commission): string[] {
	return [
		subject,
		theme
			? `Players see the theme "${theme.name}" before they start, so noticing it is no discovery and it can be nobody's category.`
			: "Players are not told the subject. Finding out that the four groups share one is a bonus, never a clue they need.",
	];
}

/** What the task calls the puzzle: its tier or, on a kids puzzle, its level. */
function describeLevel({ audience, difficulty }: ArchitectOutputSpec): string {
	return audience ? `for ${audience}` : `at the ${difficulty} tier`;
}

export function buildInitialTask({
	worlds = [],
	used,
	maxReusedWords,
	output,
	misdirection,
	commission,
}: Pick<
	ArchitectRequestInput,
	| "used"
	| "maxReusedWords"
	| "worlds"
	| "output"
	| "misdirection"
	| "commission"
>): string {
	const pictogram = output.tiles === "pictogram";
	return [
		pictogram
			? `Design one new Conexiones puzzle ${describeLevel(output)} with pictogram tiles, following your instructions.`
			: `Design one new Conexiones puzzle ${describeLevel(output)}, following your instructions.`,
		"",
		...(commission
			? [
					"Subject of all four groups (see # Subject in your instructions):",
					...describeSubject(commission),
					"",
				]
			: []),
		...(worlds.length > 0
			? [
					"Start each group from one of these worlds, in any order. They are starting points and not titles: find your own precise idea inside each one. When a world does not give four entries that every child knows, or overlaps with another group, use a different world.",
					formatList(worlds, "none"),
					"",
				]
			: []),
		"Output contract (the response schema enforces the shape; these rules complete it):",
		`- \`language\` is "${output.language}" and \`difficulty\` is "${output.difficulty}".`,
		"- `groups`: exactly four, in the order yellow, green, blue, purple, each with exactly four `words` and a distinct `category`.",
		"- `words`: the same 16 entries, shuffled so members of one group are not adjacent.",
		...(pictogram
			? [
					"- Every entry is exactly one emoji glyph: a single Unicode code point (no joiner sequences, flags, keycaps or skin tones) that the Noto Emoji font draws. Write the bare glyph with no variation selector.",
					'- `labels`: one entry per glyph, each `{ "glyph": "🦒", "label": "jirafa" }` with the natural Spanish name players would say; labels are unique and in lowercase except proper nouns.',
				]
			: [
					'- Store entries in natural casing with correct accents and ñ (for example "Lima", "árbol"); the game displays them in uppercase, so capitalization can never be a clue.',
					"- Two entries may never differ only by accents: the game compares words ignoring accents.",
				]),
		'- `misdirections[].type` must be one of: "near-miss" (three words with an obvious connection whose fourth member is missing or belongs elsewhere), "false-group" (four words with a defensible connection that cannot be selected without breaking the solution), "ambiguous" (one entry per word that plausibly fits several categories), "reinterpretation" (a word that must be re-read through its spelling, pronunciation, grammar or an expression), "red-herring" (any other deliberate decoy).',
		`- Decoy minimums for this tier: ${describeMisdirectionMinimums(misdirection)}.`,
		"- Every word listed in `misdirections` must be one of the 16 entries.",
		"- `validation.uniqueWords` is 16 and `validation.editorialNotes` is written in Spanish.",
		"",
		"Categories already used in earlier puzzles (a puzzle that repeats one is rejected; avoid close variants too):",
		formatList(
			used.categories.map(({ category }) => category),
			"none yet",
		),
		"",
		...(used.rejected.length > 0
			? [
					"Ideas a reviewer turned down, with the reason (never use one, nor a close variant):",
					formatList(
						used.rejected.map(({ idea, reason }) => `${idea}: ${reason}`),
						"none yet",
					),
					"",
				]
			: []),
		pictogram
			? `Pictograms already used in other puzzles of the same month, with their names (${
					Number.isFinite(maxReusedWords)
						? `a puzzle that reuses more than ${maxReusedWords} of them, by glyph or by name, is rejected`
						: "prefer others; repeat one only where the subject needs it"
				}):`
			: `Words already used in earlier puzzles (a puzzle that reuses more than ${maxReusedWords} of them is rejected):`,
		formatUsedEntries(used),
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
		{
			role: "user",
			content: buildInitialTask(input),
		},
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
		system: architectSystemPrompt(
			input.prompt,
			input.difficultyPrompt,
			input.tilesPrompt ?? null,
			input.subjectPrompt ?? null,
		),
		messages,
		schema: architectOutputSchema(input.output.tiles),
		schemaName: "conexiones_puzzle",
	};
}
