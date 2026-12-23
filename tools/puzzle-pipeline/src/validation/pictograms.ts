import { readFileSync } from "node:fs";

/** The code points the app's pictogram font maps, from `src/data/pictogram-coverage.json` at the repo root. */
export interface PictogramCoverage {
	font: string;
	codePoints: ReadonlySet<number>;
}

export function loadPictogramCoverage(filePath: string): PictogramCoverage {
	const raw = JSON.parse(readFileSync(filePath, "utf8")) as {
		font: string;
		ranges: string[];
	};
	const codePoints = new Set<number>();
	for (const range of raw.ranges) {
		const [startHex, endHex = startHex] = range.split("-");
		const first = Number.parseInt(startHex ?? "", 16);
		const last = Number.parseInt(endHex ?? "", 16);
		for (let codePoint = first; codePoint <= last; codePoint += 1) {
			codePoints.add(codePoint);
		}
	}
	return { font: raw.font, codePoints };
}

const VARIATION_SELECTORS = /[\uFE0E\uFE0F]/gu;

/** Drops the text/emoji presentation selectors, so "☎️" and "☎" are one glyph. */
export function stripVariationSelectors(text: string): string {
	return text.replace(VARIATION_SELECTORS, "");
}

let graphemes: Intl.Segmenter | undefined;

/**
 * Why `entry` cannot be a pictogram tile, or null when it is one glyph the
 * app's font draws: one grapheme cluster, one code point once the presentation
 * selectors are gone (no joiner sequences, flags, keycaps or skin tones),
 * pictographic, and in the font's cmap. The same rule as the app's validator.
 */
export function pictogramIssue(
	entry: string,
	coverage: PictogramCoverage,
): string | null {
	graphemes ??= new Intl.Segmenter("es", { granularity: "grapheme" });
	const clusters = [...graphemes.segment(entry)].length;
	if (clusters !== 1) {
		return `"${entry}" is ${clusters} characters; a pictogram is one glyph.`;
	}
	const codePoints = [...stripVariationSelectors(entry)].map(
		(char) => char.codePointAt(0) as number,
	);
	if (codePoints.length !== 1) {
		return `"${entry}" is an emoji sequence (joiner, flag, keycap or skin tone); use a single code point.`;
	}
	const codePoint = codePoints[0] as number;
	if (!/^\p{Extended_Pictographic}$/u.test(String.fromCodePoint(codePoint))) {
		return `"${entry}" is not a pictogram.`;
	}
	if (!coverage.codePoints.has(codePoint)) {
		return `"${entry}" (U+${codePoint.toString(16).toUpperCase()}) is not in ${coverage.font}; pick another emoji.`;
	}
	return null;
}

/** True when `entry` contains any pictographic character: a word never does. */
export function containsPictogram(entry: string): boolean {
	return /\p{Extended_Pictographic}/u.test(entry);
}
