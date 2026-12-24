import type { ResolvedConfig } from "../config.js";
import { normalizeWord } from "../game.js";
import type { RejectedIdea } from "../persistence/rejectedIdeas.js";
import {
	type ArchitectOutput,
	GROUP_SIZE,
	type Puzzle,
	type TileKind,
} from "../schema/puzzle.js";
import { canonicalText, categoryKey } from "./normalize.js";
import type { ValidationIssue } from "./structural.js";

/** One entry of an earlier puzzle; `label` is a glyph's Spanish name. */
export interface UsedEntry {
	entry: string;
	label: string | null;
	puzzleId: number;
}

/**
 * What earlier puzzles, published or accepted in this batch, already use. The
 * architect is told to avoid it and `repeatIssues` holds it to that; the blind
 * solver never sees it.
 */
export interface UsedContent {
	/** Of every puzzle: a category repeats whether words or pictures filled it. */
	categories: { category: string; puzzleId: number }[];
	/**
	 * Of the puzzles whose tiles are the run's kind: finding 🦁 is not finding
	 * LEÓN. Pictures count only in the month of the puzzle being made, because
	 * the good ones run out.
	 */
	entries: UsedEntry[];
	/** Of every pictogram puzzle, on a pictogram run: pictures may come back, but not the same four as one group. */
	groups: { category: string; puzzleId: number; entries: UsedEntry[] }[];
	/** What reviewers turned down: it is in no puzzle, so nothing else remembers it. */
	rejected: readonly RejectedIdea[];
}

/** What a puzzle that opens on `date` must not repeat. A puzzle without a date is in no month. */
export function usedContent(
	puzzles: readonly Puzzle[],
	tiles: TileKind,
	date: string,
	rejected: readonly RejectedIdea[] = [],
): UsedContent {
	const pictures = tiles === "pictogram";
	const sameKind = puzzles.filter((puzzle) => puzzle.tiles === tiles);
	const month = date.slice(0, 7);
	const entriesOf = (puzzle: Puzzle, words: readonly string[]) =>
		words.map((entry) => ({
			entry,
			label: puzzle.labels?.[entry] ?? null,
			puzzleId: puzzle.id,
		}));
	return {
		categories: puzzles.flatMap((puzzle) =>
			puzzle.groups.map(({ category }) => ({ category, puzzleId: puzzle.id })),
		),
		entries: sameKind
			.filter(({ date }) => !pictures || date?.slice(0, 7) === month)
			.flatMap((puzzle) =>
				puzzle.groups.flatMap(({ words }) => entriesOf(puzzle, words)),
			),
		groups: pictures
			? sameKind.flatMap((puzzle) =>
					puzzle.groups.map(({ category, words }) => ({
						category,
						puzzleId: puzzle.id,
						entries: entriesOf(puzzle, words),
					})),
				)
			: [],
		rejected,
	};
}

/**
 * How many used entries a puzzle may bring back. A themed pictogram puzzle has
 * no limit: a holiday has only so many pictures.
 */
export function reuseLimit({
	output,
	commission,
	validation,
}: Pick<ResolvedConfig, "output" | "commission" | "validation">): number {
	return output.tiles === "pictogram" && commission?.theme
		? Number.POSITIVE_INFINITY
		: validation.maxReusedWords;
}

/** The spellings that make two entries the same, whatever their spaces: the word, or the glyph and its name (🐭 and 🐁 are both «ratón»). */
function entryKeys(entry: string, label: string | null | undefined): string[] {
	return [entry, label ?? ""]
		.map((text) => normalizeWord(canonicalText(text)))
		.filter(Boolean);
}

/** `"sierra" (#5, #7)`, or `"🐭 ratón" (#8)` on a pictogram puzzle. */
function describeEntry(
	entry: string,
	label: string | undefined,
	puzzleIds: readonly number[],
): string {
	const ids = [...new Set(puzzleIds)].map((id) => `#${id}`).join(", ");
	return `"${label ? `${entry} ${label}` : entry}" (${ids})`;
}

/**
 * A candidate may not bring back a category of an earlier puzzle or one that a
 * reviewer turned down, a group of four pictures under a new name, nor more
 * than `maxReusedWords` of the used entries. Each message names what to change.
 */
export function repeatIssues(
	candidate: ArchitectOutput,
	used: UsedContent,
	maxReusedWords: number,
): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	for (const { category, difficulty } of candidate.groups) {
		const key = categoryKey(category);
		const earlier = used.categories.find(
			(other) => key !== "" && categoryKey(other.category) === key,
		);
		if (earlier) {
			issues.push({
				code: "category-reused",
				difficulty,
				message: `Category "${category}" (${difficulty}) was already used in puzzle #${earlier.puzzleId} as "${earlier.category}". Build this group on a different idea.`,
			});
		}
		const turnedDown = used.rejected.find(
			({ idea }) => key !== "" && categoryKey(idea) === key,
		);
		if (turnedDown) {
			issues.push({
				code: "idea-rejected",
				difficulty,
				message: `Category "${category}" (${difficulty}) was turned down by a reviewer ("${turnedDown.reason}"). Build this group on a different idea.`,
			});
		}
	}

	const labels = new Map(
		candidate.labels?.map(({ glyph, label }) => [glyph, label]),
	);
	const matching = (entry: string, others: readonly UsedEntry[]) => {
		const keys = entryKeys(entry, labels.get(entry));
		return others.filter((other) =>
			entryKeys(other.entry, other.label).some((key) => keys.includes(key)),
		);
	};
	/** Whether each entry can have an earlier one of its own: two new pictures may both look like the same old one. */
	const pairUp = (
		[entry, ...rest]: readonly string[],
		others: readonly UsedEntry[],
	): boolean =>
		entry === undefined ||
		matching(entry, others).some((match) =>
			pairUp(
				rest,
				others.filter((other) => other !== match),
			),
		);
	for (const { category, difficulty, words } of candidate.groups) {
		const earlier = used.groups.find(
			({ entries }) => words.length === GROUP_SIZE && pairUp(words, entries),
		);
		if (earlier) {
			issues.push({
				code: "group-reused",
				difficulty,
				words,
				message: `The four entries of "${category}" (${difficulty}) were already one group in puzzle #${earlier.puzzleId}, "${earlier.category}". Build this group with others.`,
			});
		}
	}

	const reused = new Map<string, string>();
	for (const entry of candidate.groups.flatMap((group) => group.words)) {
		const label = labels.get(entry);
		const earlier = matching(entry, used.entries);
		if (earlier.length > 0) {
			reused.set(
				entry,
				describeEntry(
					entry,
					label,
					earlier.map(({ puzzleId }) => puzzleId),
				),
			);
		}
	}
	if (reused.size > maxReusedWords) {
		issues.push({
			code: "words-reused",
			words: [...reused.keys()],
			message: `${reused.size} entries were already used in earlier puzzles, and at most ${maxReusedWords} may be: ${[...reused.values()].join(", ")}. Replace at least ${reused.size - maxReusedWords} of them.`,
		});
	}
	return issues;
}
