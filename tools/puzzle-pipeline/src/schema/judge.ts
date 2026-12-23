import { z } from "zod";
import { DifficultySchema } from "./puzzle.js";

export const SCORE_DIMENSIONS = [
	"linguisticValidity",
	"solutionUniqueness",
	"misdirectionQuality",
	"categoryOriginality",
	"difficultyProgression",
	"vocabularyAccessibility",
] as const;
export type ScoreDimension = (typeof SCORE_DIMENSIONS)[number];

export const DimensionScoresSchema = z.object({
	linguisticValidity: z.number(),
	solutionUniqueness: z.number(),
	misdirectionQuality: z.number(),
	categoryOriginality: z.number(),
	difficultyProgression: z.number(),
	vocabularyAccessibility: z.number(),
});
export type DimensionScores = z.infer<typeof DimensionScoresSchema>;

/** Structured output of the optional editorial judge. */
export const JudgeOutputSchema = z.object({
	alternativeSolutionConfirmed: z.boolean(),
	confirmedAlternativeSolutions: z.array(
		z.object({ groups: z.array(z.array(z.string())), explanation: z.string() }),
	),
	invalidCategories: z.array(
		z.object({ difficulty: DifficultySchema, reason: z.string() }),
	),
	inconsistentTransformations: z.array(
		z.object({ difficulty: DifficultySchema, reason: z.string() }),
	),
	scores: DimensionScoresSchema,
	keepGroups: z.array(DifficultySchema),
	feedback: z.string(),
});
export type JudgeOutput = z.infer<typeof JudgeOutputSchema>;
