import { normalizeWord } from "../game.js";
import type { ArchitectOutput, Puzzle, TileKind } from "../schema/puzzle.js";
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
	/** Of the puzzles whose tiles are the run's kind: finding 🦁 is not finding LEÓN. */
	entries: UsedEntry[];
}

export function usedContent(
	puzzles: readonly Puzzle[],
	tiles: TileKind,
): UsedContent {
	return {
		categories: puzzles.flatMap((puzzle) =>
			puzzle.groups.map(({ category }) => ({ category, puzzleId: puzzle.id })),
		),
		entries: puzzles
			.filter((puzzle) => puzzle.tiles === tiles)
			.flatMap((puzzle) =>
				puzzle.groups.flatMap((group) =>
					group.words.map((entry) => ({
						entry,
						label: puzzle.labels?.[entry] ?? null,
						puzzleId: puzzle.id,
					})),
				),
			),
	};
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
 * A candidate may not bring back a category of an earlier puzzle, nor more
 * than `maxReusedWords` of their entries. Each message names what to change.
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
	}

	const labels = new Map(
		candidate.labels?.map(({ glyph, label }) => [glyph, label]),
	);
	const reused = new Map<string, string>();
	for (const entry of candidate.groups.flatMap((group) => group.words)) {
		const label = labels.get(entry);
		const keys = entryKeys(entry, label);
		const earlier = used.entries.filter((other) =>
			entryKeys(other.entry, other.label).some((key) => keys.includes(key)),
		);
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
