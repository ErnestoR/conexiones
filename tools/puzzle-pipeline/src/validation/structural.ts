import {
	type ContentIssue,
	contentIssues,
	FIRST_DATE,
	filenameForId,
	groupSchema,
	misdirectionSchema,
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
import { fitIssues } from "./fit.js";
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
	| "group-reused"
	| "words-reused"
	| "idea-rejected"
	| "text-too-long"
	| "day-taken";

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

/** What the game asks of a group's other texts. `shapeIssues` explains the category and the words better, and the clue comes later. */
const groupTexts = groupSchema.omit({
	category: true,
	clue: true,
	words: true,
});

/**
 * Deterministic validation of an architect candidate, already canonicalized.
 * What makes a puzzle valid is the game's decision: `contentIssues` and, for
 * whatever nothing here explains, its file validator. Only the shape of a
 * model's answer, whether its text fits a small phone and what it repeats are
 * checked here.
 * Every problem is reported at once, because each retry is paid for.
 * Runs before any second LLM call; a failing result short-circuits the attempt.
 */
export function validateStructure(
	candidate: ArchitectOutput,
	options: StructuralValidationOptions = {},
): ValidationResult {
	const tiles = options.tiles ?? "text";
	const shape = shapeIssues(candidate);
	const issues: ValidationIssue[] = [
		...shape,
		...contentIssues({
			...candidate,
			tiles,
			// In the file's order, so that the file check words a problem the same way.
			groups: sortGroups(candidate.groups),
			labels: (candidate.labels ?? []).map(({ glyph, label }) => [
				glyph,
				label,
			]),
		}),
	];
	if (shape.length === 0) {
		// Without the right shape there is no file to judge. With it, the file has the content issues too.
		const known = new Set(issues.map(({ message }) => message));
		issues.push(
			...fileIssues(candidate, tiles).filter(
				({ message }) => !known.has(message),
			),
		);
	}
	issues.push(...fitIssues(candidate, tiles));
	if (options.repeats) {
		const { used, maxReusedWords } = options.repeats;
		issues.push(...repeatIssues(candidate, used, maxReusedWords));
	}
	return { ok: issues.length === 0, issues };
}

/** Counts, blanks and missing groups. Where the game's schema would not tell a model what to change, the words are ours. */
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
	for (const group of groups) {
		const { category, difficulty, words } = group;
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
		issues.push(
			...schemaIssues(
				`the ${difficulty} group's `,
				groupTexts.safeParse(group),
			),
		);
	}
	for (const [index, decoy] of candidate.misdirections.entries()) {
		issues.push(
			...schemaIssues(
				`misdirections.${index}.`,
				misdirectionSchema.safeParse(decoy),
			),
		);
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

/** What the game's schema says about one part of a candidate, which `where` names. */
function schemaIssues(
	where: string,
	{
		error,
	}: ReturnType<
		typeof groupTexts.safeParse | typeof misdirectionSchema.safeParse
	>,
): ValidationIssue[] {
	return (error?.issues ?? []).map(({ path, message }) => ({
		code: "game-rule",
		message: `${where}${path.join(".")}: ${message}`,
	}));
}

/**
 * The game's verdict on the file this candidate would become, so that none is
 * accepted that `pnpm validate:puzzles` refuses. The pipeline adds the number,
 * tier, day, board, notes and clues later: here they are stand-ins that break no rule.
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
		date: FIRST_DATE,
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
	}).map(({ message }) => ({ code: "game-rule", message }));
}

export function formatIssues(issues: readonly ValidationIssue[]): string {
	return issues.map((issue) => `- [${issue.code}] ${issue.message}`).join("\n");
}
