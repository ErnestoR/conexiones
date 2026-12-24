import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { create as createFont } from "fontkit";

/** The icons are drawn at the tiles' weight, see `scripts/build-pictogram-font.ts`. */
const WEIGHT = 600;

export interface Outline {
	/** SVG path data in font units, y up. */
	path: string;
	/** The glyph's bounds in the same units. */
	box: { minX: number; minY: number; maxX: number; maxY: number };
}

/** A glyph of the installed Noto Emoji (SIL OFL 1.1) as an outline, for icons that must not load the font. */
export function glyphOutline(glyph: string): Outline {
	const codePoint = glyph.codePointAt(0) as number;
	const files = join(
		dirname(
			createRequire(import.meta.url).resolve(
				"@fontsource-variable/noto-emoji/package.json",
			),
		),
		"files",
	);
	for (const name of readdirSync(files).sort()) {
		if (!name.endsWith(".woff2")) continue;
		const font = createFont(readFileSync(join(files, name)));
		if (!("getVariation" in font) || !font.characterSet.includes(codePoint))
			continue;
		const { path } = font
			.getVariation({ wght: WEIGHT })
			.glyphForCodePoint(codePoint);
		const { minX, minY, maxX, maxY } = path.bbox;
		return { path: path.toSVG(), box: { minX, minY, maxX, maxY } };
	}
	throw new Error(`${glyph} is not in Noto Emoji`);
}
