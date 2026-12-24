import {
	type ContentIssue,
	contentIssues,
	filenameForId,
	normalizeEntry,
	PICTOGRAM_TIER,
	validatePuzzleFile,
} from "../game.js";
import {
	type ArchitectOutput,
	BOARD_SIZE,
	DIFFICULTIES,
	type Difficulty,
	GROUP_COUNT,
	GROUP_SIZE,
	labelMap,
	sortGroups,
	type TileKind,
} from "../schema/puzzle.js";
import { repeatIssues, type UsedContent } from "./repeats.js";

export type ValidationIssueCode =
	| ContentIssue["code"]
	| "group-count"
	| "group-size"
	| "difficulty-missing"
	| "difficulty-repeated"
	| "category-empty"
	| "empty-entry"
	| "word-count"
	| "label-empty"
	| "game-rule"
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
}

export interface StructuralValidationOptions {
	/** What the tiles show (default `text`). */
	tiles?: TileKind;
	/** What the candidate must not repeat (default: nothing), and how many of its entries may. */
	repeats?: { used: UsedContent; maxReusedWords: number };
}

/**
 * Deterministic validation of an architect candidate, already canonicalized.
 * What makes a puzzle valid is the game's decision: `contentIssues` and, for
 * whatever nothing here explains, its file validator. Only the shape of a
 * model's answer and what it repeats from earlier puzzles are checked here.
 * Runs before any second LLM call; a failing result short-circuits the attempt.
 */
export function validateStructure(
	candidate: ArchitectOutput,
	options: StructuralValidationOptions = {},
): ValidationResult {
	const tiles = options.tiles ?? "text";
	const issues = [
		...shapeIssues(candidate),
		...contentIssues({
			...candidate,
			tiles,
			labels: (candidate.labels ?? []).map(({ glyph, label }) => [
				glyph,
				label,
			]),
		}),
	];
	if (issues.length === 0) {
		issues.push(...fileIssues(candidate, tiles));
	}
	if (options.repeats) {
		const { used, maxReusedWords } = options.repeats;
		issues.push(...repeatIssues(candidate, used, maxReusedWords));
	}
	return { ok: issues.length === 0, issues };
}

/** Counts, blanks and missing groups. The game's schema refuses these too, but in words that do not tell a model what to change. */
function shapeIssues(candidate: ArchitectOutput): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const { groups, words: board } = candidate;
	if (groups.length !== GROUP_COUNT) {
		issues.push({
			code: "group-count",
			message: `Expected ${GROUP_COUNT} groups, got ${groups.length}.`,
		});
	}
	for (const difficulty of DIFFICULTIES) {
		const count = groups.filter(
			(group) => group.difficulty === difficulty,
		).length;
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
	for (const { category, difficulty, words } of groups) {
		if (normalizeEntry(category) === "") {
			issues.push({
				code: "category-empty",
				difficulty,
				message: `The ${difficulty} group has an empty category name.`,
			});
		}
		if (words.length !== GROUP_SIZE) {
			issues.push({
				code: "group-size",
				difficulty,
				words,
				message: `Group "${category}" (${difficulty}) has ${words.length} entries; expected ${GROUP_SIZE}.`,
			});
		}
		for (const word of words) {
			if (normalizeEntry(word) === "") {
				issues.push({
					code: "empty-entry",
					difficulty,
					message: `Group "${category}" (${difficulty}) contains an empty entry.`,
				});
			}
		}
	}
	const unique = new Set(
		groups.flatMap((group) => group.words.map(normalizeEntry)),
	);
	unique.delete("");
	if (unique.size !== BOARD_SIZE) {
		issues.push({
			code: "word-count",
			message: `Groups contain ${unique.size} unique entries; expected ${BOARD_SIZE}.`,
		});
	}
	if (board.length !== BOARD_SIZE) {
		issues.push({
			code: "word-count",
			message: `The board lists ${board.length} entries; expected ${BOARD_SIZE}.`,
		});
	}
	const labelled = new Set<string>();
	for (const { glyph, label } of candidate.labels ?? []) {
		if (labelled.has(glyph)) {
			issues.push({
				code: "label-repeated",
				words: [glyph],
				message: `"${glyph}" is labelled more than once.`,
			});
		}
		labelled.add(glyph);
		if (normalizeEntry(label) === "") {
			issues.push({
				code: "label-empty",
				words: [glyph],
				message: `"${glyph}" has an empty label.`,
			});
		}
	}
	return issues;
}

/**
 * The game's verdict on the file this candidate would become, so that none is
 * accepted that `pnpm validate:puzzles` refuses. The pipeline adds the number,
 * tier, board, notes and clues later: here they are stand-ins that break no rule.
 */
function fileIssues(
	candidate: ArchitectOutput,
	tiles: TileKind,
): ValidationIssue[] {
	const groups = sortGroups(candidate.groups);
	const id = 1;
	return validatePuzzleFile(filenameForId(id), {
		id,
		language: "es-MX",
		difficulty: PICTOGRAM_TIER,
		tiles,
		words: groups.flatMap((group) => group.words),
		groups: groups.map((group) => ({ ...group, clue: "-" })),
		...(tiles === "pictogram"
			? { labels: labelMap(candidate.labels ?? []) }
			: {}),
		misdirections: candidate.misdirections,
		validation: {
			uniqueWords: BOARD_SIZE,
			alternativeCompleteSolutionsFound: 0,
			confidence: 1,
			editorialNotes: "",
		},
	}).map(({ message }) => ({
		code: "game-rule",
		message: message.replace(
			/^groups\.(\d)\./,
			(_, index: string) => `the ${DIFFICULTIES[Number(index)]} group's `,
		),
	}));
}

export function formatIssues(issues: readonly ValidationIssue[]): string {
	return issues.map((issue) => `- [${issue.code}] ${issue.message}`).join("\n");
}
