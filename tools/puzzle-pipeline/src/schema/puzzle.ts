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
export type ArchitectOutput = z.infer<typeof ArchitectOutputSchema>;

/** The persisted, player-facing puzzle file (`puzzles/NNN.json`). */
export const PuzzleSchema = ArchitectOutputSchema.extend({
	id: z.number().int().nonnegative(),
});
export type Puzzle = z.infer<typeof PuzzleSchema>;

export const BOARD_SIZE = 16;
export const GROUP_COUNT = 4;
export const GROUP_SIZE = 4;
