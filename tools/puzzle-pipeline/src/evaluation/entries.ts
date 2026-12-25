import { normalizeEntry, normalizeWord } from "../game.js";
import type { ArchitectOutput } from "../schema/puzzle.js";

/**
 * Finds the board's entry that a judge means. It may write a picture as the
 * glyph, its name or both, and a word in any case or without its accents. The
 * exact spelling wins, and a name that could be two entries is neither: then,
 * and when nothing on the board fits, the answer is null.
 */
export function entryFinder({
	groups,
	labels,
}: Pick<ArchitectOutput, "groups" | "labels">): (
	name: string,
) => string | null {
	const labelOf = new Map(labels?.map(({ glyph, label }) => [glyph, label]));
	const entries = groups
		.flatMap(({ words }) => words)
		.map((word) => {
			const label = labelOf.get(word);
			return {
				word,
				names: label ? [word, label, `${word} ${label}`] : [word],
			};
		});
	return (name) => {
		for (const spelling of [normalizeEntry, normalizeWord]) {
			const found = entries.filter(({ names }) =>
				names.some((own) => spelling(own) === spelling(name)),
			);
			if (found.length > 0) {
				return found.length === 1 ? (found[0]?.word ?? null) : null;
			}
		}
		return null;
	};
}
