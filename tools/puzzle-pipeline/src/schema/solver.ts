import { z } from "zod";
import { DifficultySchema } from "./puzzle.js";

export const SolverGroupSchema = z.object({
	words: z.array(z.string()),
	category: z.string(),
	explanation: z.string(),
	confidence: z.number(),
	estimatedDifficulty: DifficultySchema,
});
export type SolverGroup = z.infer<typeof SolverGroupSchema>;

export const SolverAlternativeSolutionSchema = z.object({
	groups: z.array(
		z.object({
			words: z.array(z.string()),
			category: z.string(),
		}),
	),
	explanation: z.string(),
});

export const SolverRedHerringSchema = z.object({
	words: z.array(z.string()),
	apparentCategory: z.string(),
	whyRejected: z.string(),
});

/** Structured output of the blind solver. It never sees the intended solution. */
export const SolverOutputSchema = z.object({
	solution: z.array(SolverGroupSchema),
	complete: z.boolean(),
	overallConfidence: z.number(),
	alternativeCompleteSolutions: z.array(SolverAlternativeSolutionSchema),
	redHerrings: z.array(SolverRedHerringSchema),
	obscureWords: z.array(z.object({ word: z.string(), reason: z.string() })),
	unnaturalExpressions: z.array(
		z.object({ words: z.array(z.string()), reason: z.string() }),
	),
	invalidCategories: z.array(
		z.object({
			words: z.array(z.string()),
			category: z.string(),
			reason: z.string(),
		}),
	),
	notes: z.string(),
});
export type SolverOutput = z.infer<typeof SolverOutputSchema>;
