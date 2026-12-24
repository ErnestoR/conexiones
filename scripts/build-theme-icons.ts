// Writes src/data/theme-icons.json: the icon of every theme in
// src/data/themes.json as an SVG outline cut out of Noto Emoji. Run it after
// adding a theme, changing its icon or upgrading @fontsource-variable/noto-emoji:
//   pnpm build:theme-icons
// `pnpm test` fails while the file is out of date.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { THEME_IDS, THEMES } from "../src/data/themes.ts";
import { glyphOutline } from "./noto-emoji.ts";

interface ThemeIcon {
	/** A square around the glyph, y down. */
	viewBox: string;
	/** Font units, y up: draw it with `scale(1 -1)`. */
	path: string;
}

export function themeIcons(): Record<string, ThemeIcon> {
	return Object.fromEntries(
		THEME_IDS.map((id) => {
			const { path, box } = glyphOutline(THEMES[id].icon);
			const side = Math.ceil(
				Math.max(box.maxX - box.minX, box.maxY - box.minY),
			);
			const x = Math.round((box.minX + box.maxX - side) / 2);
			const y = Math.round((-box.minY - box.maxY - side) / 2);
			return [id, { viewBox: `${x} ${y} ${side} ${side}`, path }];
		}),
	);
}

if (import.meta.main) {
	const out = join(
		import.meta.dirname,
		"..",
		"src",
		"data",
		"theme-icons.json",
	);
	writeFileSync(out, `${JSON.stringify(themeIcons(), null, "\t")}\n`);
	console.log(`✔ ${THEME_IDS.length} theme icon(s) -> ${out}`);
}
