import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { create as createFont } from "fontkit";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
	DIFFICULTY_TIERS,
	type DifficultyTier,
	PICTOGRAM_TIER,
	type TileKind,
} from "~/data/schema";
import { DifficultyIndicator } from "./DifficultyIndicator";
import { tierLabel } from "./difficulty";
import { PICTOGRAM_ICON_PATH } from "./PictogramIcon";

const render = (tier: DifficultyTier, tiles: TileKind, showLabel = false) =>
	renderToStaticMarkup(
		createElement(DifficultyIndicator, { tier, tiles, showLabel }),
	);

describe("DifficultyIndicator", () => {
	it("draws the tier's bars on a text puzzle", () => {
		for (const tier of DIFFICULTY_TIERS) {
			const html = render(tier, "text");
			expect(html).toContain(`aria-label="${tierLabel(tier)}"`);
			expect(html).toContain(`title="${tierLabel(tier)}"`);
			expect(html.match(/data-lit=/g)).toHaveLength(3);
			expect(html).not.toContain("<svg");
		}
	});

	it("draws the icon instead of the bars on a pictogram puzzle", () => {
		const html = render(PICTOGRAM_TIER, "pictogram");
		expect(html).toContain('aria-label="Pictogramas"');
		expect(html).toContain('title="Pictogramas"');
		expect(html).toContain(PICTOGRAM_ICON_PATH);
		expect(html).not.toContain("data-lit");
		expect(html).not.toContain("Dificultad");
	});

	it("prints the tier's name, or Pictogramas, only when asked", () => {
		expect(render("medium", "text", true)).toContain(">media</span>");
		expect(render("medium", "text")).not.toContain(">media</span>");
		const labelled = render(PICTOGRAM_TIER, "pictogram", true);
		expect(labelled).toContain(">Pictogramas</span>");
		expect(labelled).not.toContain("media");
		expect(render(PICTOGRAM_TIER, "pictogram")).not.toContain(
			">Pictogramas</span>",
		);
	});
});

describe("pictogram icon", () => {
	it("is the installed Noto Emoji's 😛 at the tiles' weight", () => {
		const files = join(
			dirname(
				createRequire(import.meta.url).resolve(
					"@fontsource-variable/noto-emoji/package.json",
				),
			),
			"files",
		);
		const outlines = readdirSync(files)
			.filter((name) => name.endsWith(".woff2"))
			.flatMap((name) => {
				const font = createFont(readFileSync(join(files, name)));
				return "getVariation" in font && font.characterSet.includes(0x1f61b)
					? [
							font
								.getVariation({ wght: 600 })
								.glyphForCodePoint(0x1f61b)
								.path.toSVG(),
						]
					: [];
			});
		expect(outlines).toEqual([PICTOGRAM_ICON_PATH]);
	});
});
