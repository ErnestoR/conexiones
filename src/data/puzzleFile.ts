/**
 * What a file of `puzzles/` has to be. `pnpm validate:puzzles`, the build and
 * the generator check it; the game itself never does, so nothing that a player
 * downloads may import this module: it brings all of zod along.
 */
import { z } from "zod";
import { clueIssues } from "./clues.ts";
import { pictogramIssue, stripVariationSelectors } from "./pictograms.ts";
import {
	AUDIENCES,
	DIFFICULTIES,
	DIFFICULTY_TIERS,
	type Difficulty,
	dayType,
	FIRST_DATE,
	idFromFilename,
	isKids,
	isPlaceholderId,
	KIDS_TIER,
	PICTOGRAM_TIER,
	pictogramLabels,
	type TileKind,
} from "./schema.ts";
import { THEME_IDS } from "./themes.ts";

const text = z.string().min(1);
const difficultySchema = z.enum(DIFFICULTIES);

export const groupSchema = z.object({
	difficulty: difficultySchema,
	category: text,
	/** The first tip: a sentence that points at the group's idea without naming it (see `clues.ts`). */
	clue: z
		.string({
			error:
				"no clue; `pnpm -C tools/puzzle-pipeline write-clues` writes the missing ones",
		})
		.min(1),
	mechanic: text,
	words: z.tuple([text, text, text, text]),
	explanation: text,
});

export const misdirectionSchema = z.object({
	apparentCategory: text,
	words: z.array(text).min(1),
	type: text,
	explanation: text,
});

const puzzleBase = z.object({
	id: z.number().int().positive(),
	language: text,
	/** Marks a kids puzzle. */
	audience: z
		.enum(AUDIENCES, {
			error: ({ input }) =>
				`${JSON.stringify(input)} is not ${AUDIENCES.join(" or ")}; a puzzle for everybody has no audience`,
		})
		.optional(),
	difficulty: z.enum(DIFFICULTY_TIERS),
	/** Marks a themed puzzle (see `themes.json`). */
	theme: z
		.enum(THEME_IDS, {
			error: ({ input }) =>
				`unknown theme ${JSON.stringify(input)}; themes.json has ${THEME_IDS.join(", ")}`,
		})
		.optional(),
	/** The day it opens, at midnight in each player's own calendar, and is one of the daily puzzles. */
	date: z.iso
		.date({
			abort: true,
			error: ({ input }) =>
				input === undefined
					? "no date; `pnpm schedule:puzzles --write` gives it the next free day of its type"
					: `${JSON.stringify(input)} is not a day such as 2026-12-25`,
		})
		.refine((date) => date >= FIRST_DATE, {
			error: `the calendar starts on ${FIRST_DATE}`,
		}),
	/** The 16 entries in the order the grid shows them. A permutation of the group words. */
	words: z.array(text).length(16),
	groups: z.tuple([groupSchema, groupSchema, groupSchema, groupSchema]),
	misdirections: z.array(misdirectionSchema),
	validation: z.object({
		uniqueWords: z.number().int(),
		alternativeCompleteSolutionsFound: z.number().int(),
		confidence: z.number().min(0).max(1),
		editorialNotes: z.string(),
	}),
});

/** A file without `tiles` is a text puzzle. */
function defaultTiles(raw: unknown): unknown {
	return raw !== null && typeof raw === "object" && !("tiles" in raw)
		? { tiles: "text", ...raw }
		: raw;
}

const textTiles = {
	tiles: z.literal("text"),
	labels: z
		.undefined({ error: "`labels` belongs to pictogram puzzles only" })
		.optional(),
};
const pictogramTiles = {
	tiles: z.literal("pictogram"),
	/** The Spanish name of every glyph, keyed by the glyph: the tile's accessible name and the end screen's caption. */
	labels: z.record(z.string(), text),
};

export const puzzleSchema = z.preprocess(
	defaultTiles,
	z.discriminatedUnion("tiles", [
		puzzleBase.extend(textTiles),
		puzzleBase.extend(pictogramTiles),
	]),
);
/** A puzzle with everything its file has, the editor's notes too. */
export type PuzzleFile = z.infer<typeof puzzleSchema>;

const playerGroup = groupSchema.omit({ mechanic: true });
const playerBase = puzzleBase
	.omit({ language: true, validation: true })
	.extend({
		groups: z.tuple([playerGroup, playerGroup, playerGroup, playerGroup]),
		/** Only the words, for the second tip. */
		misdirections: z.array(misdirectionSchema.pick({ words: true })),
	});

/**
 * What the game gets of a puzzle file, as `Puzzle`: the build drops the rest,
 * which is for editors and was over a quarter of all that a player downloaded. To
 * give the game something more of a file, add it here.
 */
export const playerSchema = z.preprocess(
	defaultTiles,
	z.discriminatedUnion("tiles", [
		playerBase.extend(textTiles),
		playerBase.extend(pictogramTiles),
	]),
);

/** Lowercase, accent-stripped form used to detect near-duplicate words; presentation selectors never tell two glyphs apart. */
export function normalizeWord(word: string): string {
	return stripVariationSelectors(word)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.trim();
}

/** The same entry however it is typed: case, stray whitespace and presentation selectors do not count. Accents do, so SI is not SÍ. */
export function normalizeEntry(entry: string): string {
	return stripVariationSelectors(entry)
		.normalize("NFC")
		.trim()
		.replace(/\s+/g, " ")
		.toLowerCase();
}

export interface ValidationIssue {
	file: string;
	message: string;
}

/** What the content rules read: a puzzle file, or a candidate of the generator, which can have any number of groups, words and labels. */
export interface PuzzleContent {
	tiles: TileKind;
	words: readonly string[];
	groups: readonly {
		difficulty: Difficulty;
		category: string;
		words: readonly string[];
	}[];
	misdirections: readonly {
		apparentCategory: string;
		words: readonly string[];
	}[];
	/** Glyph and name; empty on a text puzzle. */
	labels: readonly (readonly [glyph: string, label: string])[];
}

export interface ContentIssue {
	code:
		| "category-repeated"
		| "word-in-multiple-groups"
		| "duplicate-word"
		| "accent-variant"
		| "board-missing-word"
		| "board-extra-word"
		| "misdirection-unknown-word"
		| "pictogram-in-text"
		| "pictogram-invalid"
		| "label-missing"
		| "label-unknown-glyph"
		| "label-repeated";
	/** Names what to change: people read it, and so does the model that wrote the candidate. */
	message: string;
	words?: string[];
	difficulty?: Difficulty;
}

/** The texts that `key` makes equal, one list for each that appears more than once. */
function repeated(
	texts: readonly string[],
	key: (text: string) => string,
): string[][] {
	const byKey = new Map<string, string[]>();
	for (const text of texts) {
		const same = byKey.get(key(text));
		if (same) same.push(text);
		else byKey.set(key(text), [text]);
	}
	return [...byKey.values()].filter((same) => same.length > 1);
}

/**
 * The rules about a puzzle's words, categories, decoys and labels. The only
 * copy: `pnpm validate:puzzles` runs it on files, and the generator in
 * tools/puzzle-pipeline on each candidate, whose issues go back to the model.
 */
export function contentIssues(puzzle: PuzzleContent): ContentIssue[] {
	const issues: ContentIssue[] = [];
	const entries = puzzle.groups.flatMap(({ difficulty, words }) =>
		words.map((word) => ({ word, difficulty })),
	);
	const groupWords = entries.map(({ word }) => word);

	const categories = puzzle.groups.map(({ category }) => category);
	for (const [category] of repeated(categories, normalizeWord))
		issues.push({
			code: "category-repeated",
			message: `Category "${category}" is used by more than one group.`,
		});

	for (const words of repeated(groupWords, normalizeWord)) {
		const owners = new Set(
			entries
				.filter(({ word }) => words.includes(word))
				.map(({ difficulty }) => difficulty),
		);
		if (new Set(words.map(normalizeEntry)).size > 1)
			issues.push({
				code: "accent-variant",
				words,
				message: `Entries differ only by accents: ${words.join(", ")}. The game compares words ignoring accents, so one of them must change.`,
			});
		else if (owners.size > 1)
			issues.push({
				code: "word-in-multiple-groups",
				words,
				message: `"${words[0]}" appears in more than one group (${[...owners].join(", ")}).`,
			});
		else
			issues.push({
				code: "duplicate-word",
				words,
				message: `Duplicate entries after normalization: ${words.map((word) => `"${word}"`).join(", ")}.`,
			});
	}

	for (const words of repeated(puzzle.words, normalizeEntry))
		issues.push({
			code: "duplicate-word",
			words,
			message: `The board lists "${words[0]}" more than once.`,
		});
	const missing = groupWords.filter((word) => !puzzle.words.includes(word));
	if (missing.length > 0)
		issues.push({
			code: "board-missing-word",
			words: missing,
			message: `Entries in groups but missing from the board: ${missing.join(", ")}.`,
		});
	const extra = puzzle.words.filter((word) => !groupWords.includes(word));
	if (extra.length > 0)
		issues.push({
			code: "board-extra-word",
			words: extra,
			message: `Entries on the board that belong to no group: ${extra.join(", ")}.`,
		});

	for (const { apparentCategory, words } of puzzle.misdirections) {
		const unknown = words.filter((word) => !groupWords.includes(word));
		if (unknown.length > 0)
			issues.push({
				code: "misdirection-unknown-word",
				words: unknown,
				message: `Misdirection "${apparentCategory}" references entries that are not on the board: ${unknown.join(", ")}.`,
			});
	}

	if (puzzle.tiles === "text") {
		for (const { word, difficulty } of entries)
			if (/\p{Extended_Pictographic}/u.test(word))
				issues.push({
					code: "pictogram-in-text",
					difficulty,
					words: [word],
					message: `"${word}" is a pictogram; a text puzzle never mixes words and pictograms.`,
				});
		return issues;
	}
	const labelled = new Set(puzzle.labels.map(([glyph]) => glyph));
	for (const { word, difficulty } of entries) {
		const issue = pictogramIssue(word);
		if (issue)
			issues.push({
				code: "pictogram-invalid",
				difficulty,
				words: [word],
				message: issue,
			});
		if (!labelled.has(word))
			issues.push({
				code: "label-missing",
				difficulty,
				words: [word],
				message: `"${word}" has no label; every glyph needs its Spanish name.`,
			});
	}
	for (const [glyph, label] of puzzle.labels)
		if (!groupWords.includes(glyph))
			issues.push({
				code: "label-unknown-glyph",
				words: [glyph],
				message: `Label "${label}" names "${glyph}", which is not on the board.`,
			});
	const labels = puzzle.labels.map(([, label]) => label);
	for (const [label] of repeated(labels, normalizeWord))
		issues.push({
			code: "label-repeated",
			message: `Two glyphs share the label "${label}"; names must be unique.`,
		});
	return issues;
}

/**
 * Checks one puzzle file against the data rules in CLAUDE.md: schema shape,
 * id matching the file name, 16 unique words that the grid permutes exactly,
 * the four difficulties in order, NFC text without stray whitespace, clues that
 * do not give their group away, and the pictogram rules when the tiles are
 * pictograms.
 */
export function validatePuzzleFile(
	file: string,
	raw: unknown,
): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const fail = (message: string) => issues.push({ file, message });

	const parsed = puzzleSchema.safeParse(raw);
	if (!parsed.success) {
		for (const issue of parsed.error.issues)
			fail(`${issue.path.join(".") || "(root)"}: ${issue.message}`);
		return issues;
	}
	const puzzle = parsed.data;

	const expectedId = idFromFilename(file);
	if (expectedId === null)
		fail("file name must be a zero-padded 3-digit number, like 007.json");
	else if (expectedId !== puzzle.id)
		fail(`id ${puzzle.id} does not match file name (expected ${expectedId})`);

	const difficulties = puzzle.groups.map((g) => g.difficulty);
	if (difficulties.join() !== DIFFICULTIES.join()) {
		fail(
			`groups must be in order ${DIFFICULTIES.join(", ")}; got ${difficulties.join(", ")}`,
		);
	}

	const strings = [
		...puzzle.words,
		...puzzle.groups.flatMap((g) => [
			g.category,
			g.clue,
			g.explanation,
			...g.words,
		]),
		...(puzzle.tiles === "pictogram" ? Object.values(puzzle.labels) : []),
	];
	for (const value of strings) {
		if (value !== value.normalize("NFC"))
			fail(`"${value}" is not NFC-normalized`);
		if (value !== value.trim()) fail(`"${value}" has surrounding whitespace`);
		if (/\s{2,}/.test(value)) fail(`"${value}" has repeated whitespace`);
	}

	const labels = pictogramLabels(puzzle);
	for (const { message } of contentIssues({
		...puzzle,
		labels: Object.entries(labels ?? {}),
	}))
		fail(message);

	if (isKids(puzzle)) {
		if (puzzle.difficulty !== KIDS_TIER)
			fail(`kids puzzles are always ${KIDS_TIER}; got ${puzzle.difficulty}`);
	} else if (
		puzzle.tiles === "pictogram" &&
		puzzle.difficulty !== PICTOGRAM_TIER
	)
		fail(
			`pictogram puzzles are always ${PICTOGRAM_TIER}; got ${puzzle.difficulty}`,
		);

	for (const { difficulty, category, clue, words } of puzzle.groups) {
		const entries = words.map((word) => labels?.[word] ?? word);
		for (const issue of clueIssues(clue, { category, entries }))
			fail(`the ${difficulty} group's clue ${issue}`);
	}

	return issues;
}

/** Validates a whole folder of puzzle files, including unique ids and one puzzle of each type a day. */
export function validatePuzzleFiles(
	files: readonly { file: string; data: unknown }[],
): ValidationIssue[] {
	const issues = files.flatMap(({ file, data }) =>
		validatePuzzleFile(file, data),
	);
	const seenIds = new Map<number, string>();
	const seenDays = new Map<string, string>();
	for (const { file, data } of files) {
		const parsed = puzzleSchema.safeParse(data);
		if (!parsed.success) continue;
		const previous = seenIds.get(parsed.data.id);
		if (previous)
			issues.push({
				file,
				message: `id ${parsed.data.id} is already used by ${previous}`,
			});
		seenIds.set(parsed.data.id, file);
		const { id, date } = parsed.data;
		const type = dayType(parsed.data);
		// Placeholders are never played beside the real puzzles, so they share no day with them.
		const day = `${date} ${type} ${isPlaceholderId(id)}`;
		const taken = seenDays.get(day);
		if (taken)
			issues.push({
				file,
				message: `${date} already has its ${type} puzzle, ${taken}`,
			});
		else seenDays.set(day, file);
	}
	return issues;
}
