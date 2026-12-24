import { z } from "zod";
import { DifficultySchema } from "./puzzle.js";

/** Structured output of the clue writer: one clue for each group it was asked about. */
export const ClueOutputSchema = z.object({
	clues: z.array(z.object({ difficulty: DifficultySchema, clue: z.string() })),
});
export type ClueOutput = z.infer<typeof ClueOutputSchema>;
