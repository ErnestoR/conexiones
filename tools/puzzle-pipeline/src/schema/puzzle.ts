import { z } from "zod";

export const DIFFICULTIES = ["yellow", "green", "blue", "purple"] as const;
export const DifficultySchema = z.enum(DIFFICULTIES);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const DIFFICULTY_RANK: Record<Difficulty, number> = {
	yellow: 0,
	green: 1,
	blue: 2,
	purple: 3,
};

/** Puzzle-level difficulty tier, stamped by the pipeline from `--difficulty`; the app shows it as a one-to-three-bar meter. */
export const DIFFICULTY_TIERS = ["easy", "medium", "hard"] as const;
export const DifficultyTierSchema = z.enum(DIFFICULTY_TIERS);
export type DifficultyTier = z.infer<typeof DifficultyTierSchema>;

/** What the 16 tiles show: each entry as a word, or each entry as one emoji glyph drawn in the app's pictogram font. */
export const TILE_KINDS = ["text", "pictogram"] as const;
export const TileKindSchema = z.enum(TILE_KINDS);
export type TileKind = z.infer<typeof TileKindSchema>;

/** Pictogram puzzles are always commissioned at this tier; `--tiles pictogram` sets it and rejects any other. */
export const PICTOGRAM_TIER: DifficultyTier = "medium";

export const MISDIRECTION_TYPES = [
	"near-miss",
	"false-group",
	"ambiguous",
	"reinterpretation",
	"red-herring",
] as const;
export const MisdirectionTypeSchema = z.enum(MISDIRECTION_TYPES);
export type MisdirectionType = z.infer<typeof MisdirectionTypeSchema>;

export const GroupSchema = z.object({
	difficulty: DifficultySchema,
	category: z.string(),
	mechanic: z.string(),
	words: z.array(z.string()),
	explanation: z.string(),
});
export type Group = z.infer<typeof GroupSchema>;

export const MisdirectionSchema = z.object({
	apparentCategory: z.string(),
	words: z.array(z.string()),
	type: MisdirectionTypeSchema,
	explanation: z.string(),
});
export type Misdirection = z.infer<typeof MisdirectionSchema>;

export const PuzzleValidationSchema = z.object({
	uniqueWords: z.number().int(),
	alternativeCompleteSolutionsFound: z.number().int(),
	confidence: z.number(),
	editorialNotes: z.string(),
});
export type PuzzleValidation = z.infer<typeof PuzzleValidationSchema>;

/** One pictogram's Spanish name, as the architect returns it (a list, which structured output handles better than a map). */
export const LabelSchema = z.object({ glyph: z.string(), label: z.string() });
export type Label = z.infer<typeof LabelSchema>;

/**
 * What the architect returns as structured output. Only shapes and enums are
 * enforced here; counts, duplicates and board/group consistency are checked
 * deterministically so that failures become actionable retry feedback.
 */
export const ArchitectOutputSchema = z.object({
	language: z.string(),
	difficulty: z.string(),
	words: z.array(z.string()),
	groups: z.array(GroupSchema),
	misdirections: z.array(MisdirectionSchema),
	validation: PuzzleValidationSchema,
});
/** The pictogram architect also names every glyph. */
export const PictogramArchitectOutputSchema = ArchitectOutputSchema.extend({
	labels: z.array(LabelSchema),
});
export type ArchitectOutput = z.infer<typeof ArchitectOutputSchema> & {
	labels?: Label[] | undefined;
};

/** The response schema for a run's tiles: labels are required of a pictogram architect and never asked of a text one. */
export function architectOutputSchema(
	tiles: TileKind,
): z.ZodType<ArchitectOutput> {
	return tiles === "pictogram"
		? PictogramArchitectOutputSchema
		: ArchitectOutputSchema;
}

/** A group of a puzzle file. The clue comes after the puzzle is accepted (see `writeClues`), so a candidate has none, and neither do old files until `pnpm write-clues`. */
export const PuzzleGroupSchema = GroupSchema.extend({
	clue: z.string().optional(),
});
export type PuzzleGroup = z.infer<typeof PuzzleGroupSchema>;

/**
 * The persisted, player-facing puzzle file (`puzzles/NNN.json`); `difficulty`
 * is the tier the pipeline stamped, whatever the architect echoed. A file
 * without `tiles` is a text puzzle; a pictogram puzzle maps every glyph to its
 * Spanish name in `labels`. An event puzzle carries its `theme` and, when it is
 * the daily puzzle of a day, that `date`.
 */
export const PuzzleSchema = ArchitectOutputSchema.extend({
	id: z.number().int().nonnegative(),
	difficulty: DifficultyTierSchema,
	groups: z.array(PuzzleGroupSchema),
	tiles: TileKindSchema.default("text"),
	theme: z.string().optional(),
	date: z.string().optional(),
	labels: z.record(z.string(), z.string()).optional(),
});
export type Puzzle = z.infer<typeof PuzzleSchema>;

export const BOARD_SIZE = 16;
export const GROUP_COUNT = 4;
export const GROUP_SIZE = 4;
