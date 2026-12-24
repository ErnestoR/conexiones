import { normalizeWord } from "../game.js";

/** NFC + trimmed + single spaces, case preserved. Used when persisting text. */
export function canonicalText(text: string): string {
	return text.normalize("NFC").trim().replace(/\s+/g, " ");
}

/** Category key: letters and digits only, so case, accents, punctuation, blanks (`___`) and spacing never tell two categories apart. */
export function categoryKey(category: string): string {
	return normalizeWord(category)
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
}
