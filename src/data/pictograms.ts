import coverage from "./pictogram-coverage.json" with { type: "json" };

/** The emoji font the pictogram tiles are drawn with, as recorded when the coverage list was built. */
export const PICTOGRAM_FONT = {
	name: coverage.font,
	version: coverage.version,
} as const;

function expandRanges(ranges: readonly string[]): Set<number> {
	const codePoints = new Set<number>();
	for (const range of ranges) {
		const [startHex, endHex = startHex] = range.split("-");
		const first = Number.parseInt(startHex ?? "", 16);
		const last = Number.parseInt(endHex ?? "", 16);
		for (let codePoint = first; codePoint <= last; codePoint++)
			codePoints.add(codePoint);
	}
	return codePoints;
}

/**
 * Every code point the font maps (its cmap), read once by
 * `scripts/build-pictogram-coverage.ts` and committed, so puzzle validation
 * never depends on having the font installed.
 */
export const PICTOGRAM_COVERAGE: ReadonlySet<number> = expandRanges(
	coverage.ranges,
);

const VARIATION_SELECTORS = /[\uFE0E\uFE0F]/gu;

/** Drops the text/emoji presentation selectors, so "☎️" and "☎" are the same glyph. */
export function stripVariationSelectors(text: string): string {
	return text.replace(VARIATION_SELECTORS, "");
}

let graphemes: Intl.Segmenter | undefined;

/**
 * Why `entry` cannot be a pictogram tile, or null when it is exactly one
 * glyph the font draws: one grapheme cluster, one code point once the
 * presentation selectors are gone (no joiner sequences, flags, keycaps or
 * skin tones, whose rendering a single-code-point check cannot vouch for),
 * pictographic, and in the font's cmap.
 */
export function pictogramIssue(entry: string): string | null {
	graphemes ??= new Intl.Segmenter("es", { granularity: "grapheme" });
	const clusters = [...graphemes.segment(entry)].length;
	if (clusters !== 1)
		return `"${entry}" is ${clusters} characters; a pictogram is one glyph.`;
	const codePoints = [...stripVariationSelectors(entry)].map(
		(char) => char.codePointAt(0) as number,
	);
	if (codePoints.length !== 1)
		return `"${entry}" is an emoji sequence (joiner, flag, keycap or skin tone); use a single code point.`;
	const codePoint = codePoints[0] as number;
	if (!/^\p{Extended_Pictographic}$/u.test(String.fromCodePoint(codePoint)))
		return `"${entry}" is not a pictogram.`;
	if (!PICTOGRAM_COVERAGE.has(codePoint))
		return `"${entry}" (U+${codePoint.toString(16).toUpperCase()}) is not in ${coverage.font}; pick another emoji.`;
	return null;
}

export function isPictogram(entry: string): boolean {
	return pictogramIssue(entry) === null;
}
