import { z } from "zod";
import { clueIssues } from "./clues.ts";
import { pictogramIssue, stripVariationSelectors } from "./pictograms.ts";
import { THEME_IDS } from "./themes.ts";

/** Group difficulties in display order, easiest first. */
export const DIFFICULTIES = ["yellow", "green", "blue", "purple"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY_NAMES: Record<Difficulty, string> = {
	yellow: "amarillo",
	green: "verde",
	blue: "azul",
	purple: "morado",
};

export const DIFFICULTY_EMOJI: Record<Difficulty, string> = {
	yellow: "🟨",
	green: "🟩",
	blue: "🟦",
	purple: "🟪",
};

export function difficultyIndex(difficulty: Difficulty): number {
	return DIFFICULTIES.indexOf(difficulty);
}

/** Puzzle-level difficulty tier, easiest first. The generator stamps it; the indicator lights one bar per step. */
export const DIFFICULTY_TIERS = ["easy", "medium", "hard"] as const;
export type DifficultyTier = (typeof DIFFICULTY_TIERS)[number];

export const TIER_NAMES: Record<DifficultyTier, string> = {
	easy: "fácil",
	medium: "media",
	hard: "difícil",
};

/** What the 16 tiles show: each entry as a word, or each entry as one emoji glyph drawn in the pictogram font. */
export const TILE_KINDS = ["text", "pictogram"] as const;
export type TileKind = (typeof TILE_KINDS)[number];

/** Pictogram puzzles are always published at this tier. */
export const PICTOGRAM_TIER = "medium" satisfies DifficultyTier;

/** What the archive can be narrowed to, in chip order: the puzzles of one tier, or the pictogram puzzles. */
export const ARCHIVE_FILTERS = [...DIFFICULTY_TIERS, "pictogram"] as const;
export type ArchiveFilter = (typeof ARCHIVE_FILTERS)[number];

/** Each filter's value in the archive's `dificultad` search param. */
export const FILTER_SLUGS: Record<ArchiveFilter, string> = {
	easy: "facil",
	medium: "media",
	hard: "dificil",
	pictogram: "pictogramas",
};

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
	difficulty: z.enum(DIFFICULTY_TIERS),
	/** Marks a themed puzzle, which never enters the rotation (see `themes.json`). */
	theme: z
		.enum(THEME_IDS, {
			error: ({ input }) =>
				`unknown theme ${JSON.stringify(input)}; themes.json has ${THEME_IDS.join(", ")}`,
		})
		.optional(),
	/** The day a themed puzzle is the daily one, in each player's local calendar. */
	date: z.iso.date().optional(),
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

export const puzzleSchema = z.preprocess(
	defaultTiles,
	z.discriminatedUnion("tiles", [
		puzzleBase.extend({
			tiles: z.literal("text"),
			labels: z
				.undefined({ error: "`labels` belongs to pictogram puzzles only" })
				.optional(),
		}),
		puzzleBase.extend({
			tiles: z.literal("pictogram"),
			/** The Spanish name of every glyph, keyed by the glyph: the tile's accessible name and the end screen's caption. */
			labels: z.record(z.string(), text),
		}),
	]),
);

export type Group = z.infer<typeof groupSchema>;
export type Puzzle = z.infer<typeof puzzleSchema>;
export type PictogramPuzzle = Extract<Puzzle, { tiles: "pictogram" }>;

/** The glyph names of a pictogram puzzle; null for a text puzzle, whose tiles show the words themselves. */
export function pictogramLabels(
	puzzle: Puzzle,
): Readonly<Record<string, string>> | null {
	return puzzle.tiles === "pictogram" ? puzzle.labels : null;
}

/** Lowercase, accent-stripped form used to detect near-duplicate words; presentation selectors never tell two glyphs apart. */
export function normalizeWord(word: string): string {
	return stripVariationSelectors(word)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.trim();
}

export interface ValidationIssue {
	file: string;
	message: string;
}

/** Puzzle number encoded in a file name such as `puzzles/007.json`. */
export function idFromFilename(file: string): number | null {
	const match = /(^|[\\/])(\d{3})\.json$/.exec(file);
	return match?.[2] ? Number(match[2]) : null;
}

/** Ids 900-999 are development placeholders; the real set uses lower numbers. */
export const PLACEHOLDER_IDS = { min: 900, max: 999 } as const;

export function isPlaceholderId(id: number): boolean {
	return id >= PLACEHOLDER_IDS.min && id <= PLACEHOLDER_IDS.max;
}

/**
 * The puzzles players get. Placeholders are only used while there are no real
 * puzzles, so the development set keeps working and disappears on its own once
 * the real set lands.
 */
export function playablePuzzles<T extends { id: number }>(
	all: readonly T[],
): readonly T[] {
	const real = all.filter((p) => !isPlaceholderId(p.id));
	return real.length > 0 ? real : all;
}

export function filenameForId(id: number): string {
	return `${String(id).padStart(3, "0")}.json`;
}

/** The rules that depend on what the tiles show (see "Puzzle format" in CLAUDE.md). */
function tileIssues(puzzle: Puzzle): string[] {
	const issues: string[] = [];
	const groupWords = puzzle.groups.flatMap((g) => g.words);
	if (puzzle.tiles === "text") {
		for (const word of groupWords) {
			if (/\p{Extended_Pictographic}/u.test(word))
				issues.push(
					`"${word}" is a pictogram; a text puzzle never mixes words and pictograms`,
				);
		}
		return issues;
	}
	if (puzzle.difficulty !== PICTOGRAM_TIER)
		issues.push(
			`pictogram puzzles are always ${PICTOGRAM_TIER}; got ${puzzle.difficulty}`,
		);
	for (const glyph of groupWords) {
		const issue = pictogramIssue(glyph);
		if (issue) issues.push(issue);
		if (puzzle.labels[glyph] === undefined)
			issues.push(`"${glyph}" has no label`);
	}
	for (const [glyph, label] of Object.entries(puzzle.labels)) {
		if (!groupWords.includes(glyph))
			issues.push(
				`label "${label}" names "${glyph}", which is not in the puzzle`,
			);
	}
	const seen = new Map<string, string>();
	for (const [glyph, label] of Object.entries(puzzle.labels)) {
		const key = normalizeWord(label);
		const previous = seen.get(key);
		if (previous !== undefined)
			issues.push(`label "${label}" (${glyph}) duplicates "${previous}"`);
		seen.set(key, label);
	}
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

	const categories = new Set(
		puzzle.groups.map((g) => normalizeWord(g.category)),
	);
	if (categories.size !== puzzle.groups.length)
		fail("group categories must be distinct");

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

	const groupWords = puzzle.groups.flatMap((g) => g.words);
	const seen = new Map<string, string>();
	for (const word of groupWords) {
		const key = normalizeWord(word);
		const previous = seen.get(key);
		if (previous !== undefined) fail(`"${word}" duplicates "${previous}"`);
		seen.set(key, word);
	}

	const sortedGroupWords = [...groupWords].sort();
	const sortedGridWords = [...puzzle.words].sort();
	if (sortedGroupWords.join("\u0000") !== sortedGridWords.join("\u0000")) {
		fail("`words` must contain exactly the 16 group words in any order");
	}

	for (const misdirection of puzzle.misdirections) {
		for (const word of misdirection.words) {
			if (!groupWords.includes(word))
				fail(`misdirection word "${word}" is not in the puzzle`);
		}
	}

	for (const message of tileIssues(puzzle)) fail(message);

	const labels = pictogramLabels(puzzle);
	for (const { difficulty, category, clue, words } of puzzle.groups) {
		const entries = words.map((word) => labels?.[word] ?? word);
		for (const issue of clueIssues(clue, { category, entries }))
			fail(`the ${difficulty} group's clue ${issue}`);
	}

	if (puzzle.date !== undefined && puzzle.theme === undefined)
		fail(`date ${puzzle.date} needs a theme: only event puzzles have a day`);

	return issues;
}

/** Validates a whole folder of puzzle files, including unique ids and event days across files. */
export function validatePuzzleFiles(
	files: readonly { file: string; data: unknown }[],
): ValidationIssue[] {
	const issues = files.flatMap(({ file, data }) =>
		validatePuzzleFile(file, data),
	);
	const seenIds = new Map<number, string>();
	const seenDates = new Map<string, string>();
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
		const { date } = parsed.data;
		if (date === undefined) continue;
		const claimed = seenDates.get(date);
		if (claimed)
			issues.push({
				file,
				message: `${date} is already the day of ${claimed}`,
			});
		seenDates.set(date, file);
	}
	return issues;
}
