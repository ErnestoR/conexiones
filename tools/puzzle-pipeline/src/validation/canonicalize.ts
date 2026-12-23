import type { ArchitectOutput, TileKind } from "../schema/puzzle.js";
import { canonicalText } from "./normalize.js";
import { stripVariationSelectors } from "./pictograms.js";

/**
 * Applies NFC normalization and whitespace cleanup to every player-facing
 * string. Purely lossless hygiene (no case or accent changes) so the persisted
 * file satisfies the app's "NFC strings without stray whitespace" rule. On a
 * pictogram puzzle the entries also lose their presentation selectors, so one
 * glyph has one spelling in the file.
 */
export function canonicalizeCandidate(
	candidate: ArchitectOutput,
	tiles: TileKind = "text",
): ArchitectOutput {
	const entry = (text: string): string =>
		tiles === "pictogram"
			? stripVariationSelectors(canonicalText(text))
			: canonicalText(text);
	return {
		...candidate,
		language: canonicalText(candidate.language),
		difficulty: canonicalText(candidate.difficulty),
		words: candidate.words.map(entry),
		groups: candidate.groups.map((group) => ({
			...group,
			category: canonicalText(group.category),
			mechanic: canonicalText(group.mechanic),
			words: group.words.map(entry),
			explanation: canonicalText(group.explanation),
		})),
		misdirections: candidate.misdirections.map((misdirection) => ({
			...misdirection,
			apparentCategory: canonicalText(misdirection.apparentCategory),
			words: misdirection.words.map(entry),
			explanation: canonicalText(misdirection.explanation),
		})),
		validation: {
			...candidate.validation,
			editorialNotes: canonicalText(candidate.validation.editorialNotes),
		},
		...(candidate.labels
			? {
					labels: candidate.labels.map((label) => ({
						glyph: entry(label.glyph),
						label: canonicalText(label.label),
					})),
				}
			: {}),
	};
}
