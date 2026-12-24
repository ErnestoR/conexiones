import type { MisdirectionExpectations } from "../config.js";
import { normalizeEntry } from "../game.js";
import type { ArchitectOutput } from "../schema/puzzle.js";

type DecoyKind = keyof MisdirectionExpectations;

/** How many decoys of each kind a candidate has, counted the way a tier's minimums ask for them. */
export function countDecoys(
	candidate: ArchitectOutput,
): Record<DecoyKind, number> {
	const groupOf = new Map(
		candidate.groups.flatMap(({ difficulty, words }) =>
			words.map((word) => [normalizeEntry(word), difficulty]),
		),
	);
	const count = (type: string): number =>
		candidate.misdirections.filter((entry) => entry.type === type).length;
	return {
		nearMiss: count("near-miss"),
		falseGroup: count("false-group"),
		ambiguous: count("ambiguous"),
		reinterpretation: count("reinterpretation"),
		crossGroup: candidate.misdirections.filter((entry) => {
			if (entry.type === "ambiguous" || entry.type === "reinterpretation") {
				return false;
			}
			const difficulties = new Set(
				entry.words
					.map((word) => groupOf.get(normalizeEntry(word)))
					.filter((value) => value !== undefined),
			);
			return difficulties.size >= 2;
		}).length,
	};
}

/**
 * A canonicalized candidate without the decoys that name no word: the game
 * refuses those, and one is not worth another attempt. When the tier's minimums
 * need it, it stays, and validation asks the architect for its words.
 */
export function dropEmptyDecoys(
	candidate: ArchitectOutput,
	minimums: MisdirectionExpectations,
): ArchitectOutput {
	const kept = {
		...candidate,
		misdirections: candidate.misdirections.filter(({ words }) =>
			words.some((word) => word !== ""),
		),
	};
	const counts = countDecoys(kept);
	return (Object.keys(counts) as DecoyKind[]).every(
		(kind) => counts[kind] >= minimums[kind],
	)
		? kept
		: candidate;
}
