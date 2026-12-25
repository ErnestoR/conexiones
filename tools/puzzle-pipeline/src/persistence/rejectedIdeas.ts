import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { AudienceSchema } from "../schema/puzzle.js";
import { categoryKey } from "../validation/normalize.js";
import { repoPath } from "./output.js";
import { toJsonText } from "./puzzles.js";

const RejectedIdeasSchema = z.array(
	z.object({
		/** A category, or an idea in a few words. */
		idea: z.string().trim().min(1),
		reason: z.string().trim().min(1),
		/** Whose puzzles do without it: the ordinary ones when it is absent. */
		audience: AudienceSchema.optional(),
	}),
);
export type RejectedIdea = z.infer<typeof RejectedIdeasSchema>[number];

/** Next to the metadata, so that `publish-puzzles` commits it with the puzzles. */
export function rejectedIdeasPath(generationDir: string): string {
	return path.join(generationDir, "rejected-ideas.json");
}

/** What reviewers turned down. No file is no ideas; one that cannot be read is an error that names it. */
export async function readRejectedIdeas(
	generationDir: string,
): Promise<RejectedIdea[]> {
	const file = rejectedIdeasPath(generationDir);
	try {
		return RejectedIdeasSchema.parse(JSON.parse(await readFile(file, "utf8")));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") {
			return [];
		}
		const detail =
			error instanceof z.ZodError ? z.prettifyError(error) : String(error);
		throw new Error(
			`${repoPath(file)} should be a list of { "idea", "reason" }: ${detail}`,
		);
	}
}

/** Adds an idea in alphabetical order, or gives an idea that is there its new reason. */
export async function addRejectedIdea(
	generationDir: string,
	added: RejectedIdea,
): Promise<void> {
	// Categories are compared by their letters and digits: without any, all such ideas would be the same one.
	if (categoryKey(added.idea) === "") {
		throw new Error(
			`"${added.idea}" has no letters or digits, so the generator could not recognize it. Write the idea in words.`,
		);
	}
	const others = (await readRejectedIdeas(generationDir)).filter(
		({ idea, audience }) =>
			audience !== added.audience ||
			categoryKey(idea) !== categoryKey(added.idea),
	);
	const file = rejectedIdeasPath(generationDir);
	const temporary = `${file}.${randomUUID()}.tmp`;
	await mkdir(generationDir, { recursive: true });
	await writeFile(
		temporary,
		toJsonText(
			[...others, added].sort((a, b) => a.idea.localeCompare(b.idea, "es")),
		),
	);
	await rename(temporary, file);
}
