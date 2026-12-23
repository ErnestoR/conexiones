import type { ArchitectOutput } from "../schema/puzzle.js";
import { canonicalText } from "./normalize.js";

/**
 * Applies NFC normalization and whitespace cleanup to every player-facing
 * string. Purely lossless hygiene (no case or accent changes) so the persisted
 * file satisfies the app's "NFC strings without stray whitespace" rule.
 */
export function canonicalizeCandidate(
	candidate: ArchitectOutput,
): ArchitectOutput {
	return {
		...candidate,
		language: canonicalText(candidate.language),
		difficulty: canonicalText(candidate.difficulty),
		words: candidate.words.map(canonicalText),
		groups: candidate.groups.map((group) => ({
			...group,
			category: canonicalText(group.category),
			mechanic: canonicalText(group.mechanic),
			words: group.words.map(canonicalText),
			explanation: canonicalText(group.explanation),
		})),
		misdirections: candidate.misdirections.map((misdirection) => ({
			...misdirection,
			apparentCategory: canonicalText(misdirection.apparentCategory),
			words: misdirection.words.map(canonicalText),
			explanation: canonicalText(misdirection.explanation),
		})),
		validation: {
			...candidate.validation,
			editorialNotes: canonicalText(candidate.validation.editorialNotes),
		},
	};
}
