import {
	type ArchitectOutput,
	BOARD_SIZE,
	DIFFICULTIES,
	type Difficulty,
	GROUP_COUNT,
	GROUP_SIZE,
	type TileKind,
} from "../schema/puzzle.js";
import {
	accentInsensitiveKey,
	findDuplicates,
	normalizeEntry,
} from "./normalize.js";
import {
	containsPictogram,
	type PictogramCoverage,
	pictogramIssue,
} from "./pictograms.js";
import { repeatIssues, type UsedContent } from "./repeats.js";

export type ValidationIssueCode =
	| "group-count"
	| "group-size"
	| "difficulty-missing"
	| "difficulty-repeated"
	| "category-empty"
	| "category-repeated"
	| "empty-entry"
	| "duplicate-word"
	| "word-in-multiple-groups"
	| "word-count"
	| "board-missing-word"
	| "board-extra-word"
	| "misdirection-unknown-word"
	| "accent-variant"
	| "pictogram-invalid"
	| "pictogram-in-text"
	| "label-missing"
	| "label-empty"
	| "label-unknown-glyph"
	| "label-repeated"
	| "category-reused"
	| "words-reused";

export interface ValidationIssue {
	code: ValidationIssueCode;
	message: string;
	words?: string[];
	difficulty?: Difficulty;
}

export interface ValidationResult {
	ok: boolean;
	issues: ValidationIssue[];
	warnings: ValidationIssue[];
}

export interface StructuralValidationOptions {
	/**
	 * `reject` (default) mirrors the app's validator, which compares words
	 * ignoring accents; `warn` keeps SI/SÍ-style pairs as a warning only.
	 */
	accentVariants?: "reject" | "warn";
	/** What the tiles show (default `text`); pictogram puzzles are also checked against the app's font coverage. */
	tiles?: TileKind;
	pictogramCoverage?: PictogramCoverage;
	/** What the candidate must not repeat (default: nothing), and how many of its entries may. */
	repeats?: { used: UsedContent; maxReusedWords: number };
}

/**
 * Deterministic validation of an architect candidate: its structure, and what
 * it repeats from earlier puzzles. Runs before any second LLM call; a failing
 * result short-circuits the attempt.
 */
export function validateStructure(
	candidate: ArchitectOutput,
	options: StructuralValidationOptions = {},
): ValidationResult {
	const accentPolicy = options.accentVariants ?? "reject";
	const tiles = options.tiles ?? "text";
	const issues: ValidationIssue[] = [];
	const warnings: ValidationIssue[] = [];
	const { groups, words: board } = candidate;

	if (groups.length !== GROUP_COUNT) {
		issues.push({
			code: "group-count",
			message: `Expected ${GROUP_COUNT} groups, got ${groups.length}.`,
		});
	}

	const difficultyCounts = new Map<Difficulty, number>();
	for (const group of groups) {
		difficultyCounts.set(
			group.difficulty,
			(difficultyCounts.get(group.difficulty) ?? 0) + 1,
		);
	}
	for (const difficulty of DIFFICULTIES) {
		const count = difficultyCounts.get(difficulty) ?? 0;
		if (count === 0) {
			issues.push({
				code: "difficulty-missing",
				difficulty,
				message: `No group has difficulty "${difficulty}".`,
			});
		} else if (count > 1) {
			issues.push({
				code: "difficulty-repeated",
				difficulty,
				message: `Difficulty "${difficulty}" is assigned to ${count} groups.`,
			});
		}
	}

	const categories = groups.map((group) => group.category);
	for (const group of groups) {
		if (normalizeEntry(group.category).length === 0) {
			issues.push({
				code: "category-empty",
				difficulty: group.difficulty,
				message: `The ${group.difficulty} group has an empty category name.`,
			});
		}
	}
	for (const duplicate of findDuplicates(
		categories.filter((category) => normalizeEntry(category).length > 0),
	)) {
		issues.push({
			code: "category-repeated",
			message: `Category "${duplicate.entries[0] ?? duplicate.key}" is used by more than one group.`,
		});
	}

	const groupWords: string[] = [];
	const owners = new Map<string, Set<Difficulty>>();
	for (const group of groups) {
		if (group.words.length !== GROUP_SIZE) {
			issues.push({
				code: "group-size",
				difficulty: group.difficulty,
				words: group.words,
				message: `Group "${group.category}" (${group.difficulty}) has ${group.words.length} entries; expected ${GROUP_SIZE}.`,
			});
		}
		for (const word of group.words) {
			const key = normalizeEntry(word);
			if (key.length === 0) {
				issues.push({
					code: "empty-entry",
					difficulty: group.difficulty,
					message: `Group "${group.category}" (${group.difficulty}) contains an empty entry.`,
				});
				continue;
			}
			groupWords.push(word);
			const set = owners.get(key) ?? new Set<Difficulty>();
			set.add(group.difficulty);
			owners.set(key, set);
		}
	}

	for (const duplicate of findDuplicates(groupWords)) {
		const groupOwners = owners.get(duplicate.key);
		if (groupOwners && groupOwners.size > 1) {
			issues.push({
				code: "word-in-multiple-groups",
				words: duplicate.entries,
				message: `"${duplicate.entries[0] ?? duplicate.key}" appears in more than one group (${[...groupOwners].join(", ")}).`,
			});
		} else {
			issues.push({
				code: "duplicate-word",
				words: duplicate.entries,
				message: `Duplicate entries after normalization: ${duplicate.entries.map((entry) => `"${entry}"`).join(", ")}.`,
			});
		}
	}

	const uniqueGroupKeys = new Set(groupWords.map(normalizeEntry));
	if (uniqueGroupKeys.size !== BOARD_SIZE) {
		issues.push({
			code: "word-count",
			message: `Groups contain ${uniqueGroupKeys.size} unique entries; expected ${BOARD_SIZE}.`,
		});
	}

	if (board.length !== BOARD_SIZE) {
		issues.push({
			code: "word-count",
			message: `The board lists ${board.length} entries; expected ${BOARD_SIZE}.`,
		});
	}
	for (const duplicate of findDuplicates(board)) {
		issues.push({
			code: "duplicate-word",
			words: duplicate.entries,
			message: `The board lists "${duplicate.entries[0] ?? duplicate.key}" more than once.`,
		});
	}
	const boardKeys = new Set(board.map(normalizeEntry));
	const missingFromBoard = groupWords.filter(
		(word) => !boardKeys.has(normalizeEntry(word)),
	);
	if (missingFromBoard.length > 0) {
		issues.push({
			code: "board-missing-word",
			words: missingFromBoard,
			message: `Entries in groups but missing from the board: ${missingFromBoard.join(", ")}.`,
		});
	}
	const extraOnBoard = board.filter(
		(word) => !uniqueGroupKeys.has(normalizeEntry(word)),
	);
	if (extraOnBoard.length > 0) {
		issues.push({
			code: "board-extra-word",
			words: extraOnBoard,
			message: `Entries on the board that belong to no group: ${extraOnBoard.join(", ")}.`,
		});
	}

	for (const misdirection of candidate.misdirections) {
		const unknown = misdirection.words.filter(
			(word) => !uniqueGroupKeys.has(normalizeEntry(word)),
		);
		if (unknown.length > 0) {
			issues.push({
				code: "misdirection-unknown-word",
				words: unknown,
				message: `Misdirection "${misdirection.apparentCategory}" references entries that are not on the board: ${unknown.join(", ")}.`,
			});
		}
	}

	for (const variant of findDuplicates(groupWords, accentInsensitiveKey)) {
		const issue: ValidationIssue = {
			code: "accent-variant",
			words: variant.entries,
			message: `Entries differ only by accents: ${variant.entries.join(", ")}. The game compares words ignoring accents, so one of them must change.`,
		};
		if (accentPolicy === "reject") {
			issues.push(issue);
		} else {
			warnings.push(issue);
		}
	}

	issues.push(...tileIssues(candidate, tiles, options.pictogramCoverage));
	if (options.repeats) {
		const { used, maxReusedWords } = options.repeats;
		issues.push(...repeatIssues(candidate, used, maxReusedWords));
	}

	return { ok: issues.length === 0, issues, warnings };
}

/**
 * The rules that depend on what the tiles show. A text puzzle never carries a
 * pictogram; a pictogram puzzle is one glyph per tile, every glyph in the
 * app's font, and one non-empty, unique Spanish label per glyph.
 */
function tileIssues(
	candidate: ArchitectOutput,
	tiles: TileKind,
	coverage: PictogramCoverage | undefined,
): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const entries = candidate.groups.flatMap((group) =>
		group.words.map((word) => ({ word, difficulty: group.difficulty })),
	);
	if (tiles === "text") {
		for (const { word, difficulty } of entries) {
			if (containsPictogram(word)) {
				issues.push({
					code: "pictogram-in-text",
					difficulty,
					words: [word],
					message: `"${word}" is a pictogram; a text puzzle never mixes words and pictograms.`,
				});
			}
		}
		return issues;
	}
	if (coverage) {
		for (const { word, difficulty } of entries) {
			const issue = pictogramIssue(word, coverage);
			if (issue) {
				issues.push({
					code: "pictogram-invalid",
					difficulty,
					words: [word],
					message: issue,
				});
			}
		}
	}
	const boardKeys = new Set(entries.map(({ word }) => normalizeEntry(word)));
	const labels = candidate.labels ?? [];
	const labelled = new Set<string>();
	for (const { glyph, label } of labels) {
		const key = normalizeEntry(glyph);
		if (!boardKeys.has(key)) {
			issues.push({
				code: "label-unknown-glyph",
				words: [glyph],
				message: `Label "${label}" names "${glyph}", which is not on the board.`,
			});
			continue;
		}
		if (labelled.has(key)) {
			issues.push({
				code: "label-repeated",
				words: [glyph],
				message: `"${glyph}" is labelled more than once.`,
			});
		}
		labelled.add(key);
		if (normalizeEntry(label).length === 0) {
			issues.push({
				code: "label-empty",
				words: [glyph],
				message: `"${glyph}" has an empty label.`,
			});
		}
	}
	for (const { word, difficulty } of entries) {
		if (!labelled.has(normalizeEntry(word))) {
			issues.push({
				code: "label-missing",
				difficulty,
				words: [word],
				message: `"${word}" has no label; every glyph needs its Spanish name.`,
			});
		}
	}
	for (const duplicate of findDuplicates(
		labels
			.map((label) => label.label)
			.filter((label) => normalizeEntry(label).length > 0),
	)) {
		issues.push({
			code: "label-repeated",
			message: `Two glyphs share the label "${duplicate.entries[0] ?? duplicate.key}"; names must be unique.`,
		});
	}
	return issues;
}

export function formatIssues(issues: readonly ValidationIssue[]): string {
	return issues.map((issue) => `- [${issue.code}] ${issue.message}`).join("\n");
}
