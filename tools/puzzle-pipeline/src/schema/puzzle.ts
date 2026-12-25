import { z } from "zod";
import {
	AUDIENCES,
	DIFFICULTIES,
	DIFFICULTY_TIERS,
	difficultyIndex,
	TILE_KINDS,
	type TileKind,
} from "../game.js";

export {
	type Audience,
	DIFFICULTIES,
	DIFFICULTY_TIERS,
	type Difficulty,
	type DifficultyTier,
	isKids,
	KIDS_TIER,
	PICTOGRAM_TIER,
	TILE_KINDS,
	type TileKind,
} from "../game.js";

export const DifficultySchema = z.enum(DIFFICULTIES);
export const DifficultyTierSchema = z.enum(DIFFICULTY_TIERS);
export const TileKindSchema = z.enum(TILE_KINDS);
export const AudienceSchema = z.enum(AUDIENCES);

/** Kinds of decoy the architect may name, which the score counts. The game takes any text. */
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

/** The groups in the order of the puzzle file. */
export function sortGroups(groups: readonly Group[]): Group[] {
	return [...groups].sort(
		(a, b) => difficultyIndex(a.difficulty) - difficultyIndex(b.difficulty),
	);
}

/** The architect's label list as the map the puzzle file keeps, keyed by glyph. */
export function labelMap(labels: readonly Label[]): Record<string, string> {
	return Object.fromEntries(labels.map(({ glyph, label }) => [glyph, label]));
}

/** A group of a puzzle file. The clue comes after the puzzle is accepted (see `writeClues`), so a candidate has none, and neither do old files until `pnpm write-clues`. */
export const PuzzleGroupSchema = GroupSchema.extend({
	clue: z.string().optional(),
});
export type PuzzleGroup = z.infer<typeof PuzzleGroupSchema>;

/**
 * What the generator reads of a puzzle file (`puzzles/NNN.json`), also while
 * its clues are missing. It judges nothing: whether a puzzle is valid is up to
 * the game's `validatePuzzleFile`. `difficulty` is the tier the pipeline
 * stamped, whatever the architect echoed. A file without `tiles` is a text
 * puzzle; a pictogram puzzle maps every glyph to its Spanish name in `labels`.
 * The `date` is missing until the batch, or `pnpm schedule:puzzles`, gives one.
 */
export const PuzzleSchema = ArchitectOutputSchema.extend({
	id: z.number().int().nonnegative(),
	audience: AudienceSchema.optional(),
	difficulty: DifficultyTierSchema,
	groups: z.array(PuzzleGroupSchema),
	misdirections: z.array(MisdirectionSchema.extend({ type: z.string() })),
	tiles: TileKindSchema.default("text"),
	theme: z.string().optional(),
	date: z.string().optional(),
	labels: z.record(z.string(), z.string()).optional(),
});
export type Puzzle = z.infer<typeof PuzzleSchema>;

export const BOARD_SIZE = 16;
export const GROUP_COUNT = 4;
export const GROUP_SIZE = 4;
