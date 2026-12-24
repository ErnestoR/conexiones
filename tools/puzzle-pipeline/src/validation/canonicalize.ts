import { normalizeEntry, stripVariationSelectors } from "../game.js";
import type { ArchitectOutput, TileKind } from "../schema/puzzle.js";
import { canonicalText } from "./normalize.js";

/**
 * Applies NFC normalization and whitespace cleanup to every player-facing
 * string, so the persisted file satisfies the app's "NFC strings without stray
 * whitespace" rule. On a pictogram puzzle the entries also lose their
 * presentation selectors. The groups say how an entry is spelled: the board and
 * the decoys may name it in another case, and the game wants one spelling.
 */
export function canonicalizeCandidate(
	candidate: ArchitectOutput,
	tiles: TileKind = "text",
): ArchitectOutput {
	const entry = (text: string): string =>
		tiles === "pictogram"
			? stripVariationSelectors(canonicalText(text))
			: canonicalText(text);
	const groups = candidate.groups.map((group) => ({
		...group,
		category: canonicalText(group.category),
		mechanic: canonicalText(group.mechanic),
		words: group.words.map(entry),
		explanation: canonicalText(group.explanation),
	}));
	const words = groups.flatMap((group) => group.words);
	const asInGroups = (text: string): string => {
		const word = entry(text);
		return words.includes(word)
			? word
			: (words.find((own) => normalizeEntry(own) === normalizeEntry(word)) ??
					word);
	};
	return {
		...candidate,
		language: canonicalText(candidate.language),
		difficulty: canonicalText(candidate.difficulty),
		words: candidate.words.map(asInGroups),
		groups,
		misdirections: candidate.misdirections.map((misdirection) => ({
			...misdirection,
			apparentCategory: canonicalText(misdirection.apparentCategory),
			words: misdirection.words.map(asInGroups),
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
