/**
 * Entry normalization used for every duplicate and equality check.
 *
 * Unicode NFC composes decomposed accents ("e" + U+0301 -> "é"), whitespace is
 * trimmed and collapsed, emoji presentation selectors are dropped (☎️ and ☎ are
 * one glyph), and case is folded with Spanish rules. Accents are never removed
 * here: SI and SÍ, EL and ÉL, PAPA and PAPÁ remain distinct.
 */
export function normalizeEntry(entry: string): string {
	return canonicalText(entry)
		.replace(/[\uFE0E\uFE0F]/gu, "")
		.toLocaleLowerCase("es");
}

/** NFC + trimmed + single spaces, case preserved. Used when persisting text. */
export function canonicalText(text: string): string {
	return text.normalize("NFC").trim().replace(/\s+/g, " ");
}

/**
 * Accent-insensitive key. The app's own validator treats entries that differ
 * only by diacritics as duplicates, so the pipeline reports them separately
 * (see `validation.accentVariants` in config). Never used for plain equality.
 */
export function accentInsensitiveKey(entry: string): string {
	return normalizeEntry(entry)
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.normalize("NFC");
}

/** Category key: letters and digits only, so case, accents, punctuation, blanks (`___`) and spacing never tell two categories apart. */
export function categoryKey(category: string): string {
	return accentInsensitiveKey(category)
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
}

export function sameEntry(a: string, b: string): boolean {
	return normalizeEntry(a) === normalizeEntry(b);
}

export interface DuplicateSet {
	key: string;
	entries: string[];
}

export function findDuplicates(
	entries: readonly string[],
	keyFn: (entry: string) => string = normalizeEntry,
): DuplicateSet[] {
	const byKey = new Map<string, string[]>();
	for (const entry of entries) {
		const key = keyFn(entry);
		const list = byKey.get(key);
		if (list) {
			list.push(entry);
		} else {
			byKey.set(key, [entry]);
		}
	}
	const duplicates: DuplicateSet[] = [];
	for (const [key, list] of byKey) {
		if (list.length > 1) {
			duplicates.push({ key, entries: list });
		}
	}
	return duplicates;
}

export function uniqueNormalized(entries: readonly string[]): Set<string> {
	return new Set(entries.map(normalizeEntry));
}
