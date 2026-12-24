import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
	DIFFICULTY_TIERS,
	type DifficultyTier,
	PICTOGRAM_TIER,
	type TileKind,
} from "~/data/schema";
import { glyphOutline } from "../../scripts/noto-emoji";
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
		expect(glyphOutline("😛").path).toBe(PICTOGRAM_ICON_PATH);
	});
});
