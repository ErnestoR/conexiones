import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../src/config.js";
import { readExistingPuzzles } from "../src/persistence/puzzles.js";
import {
	SAMPLE_ARCHITECT_OUTPUT,
	SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT,
} from "../src/provider/fixtures.js";
import type { TileKind } from "../src/schema/puzzle.js";
import { fitIssues } from "../src/validation/fit.js";
import { validateStructure } from "../src/validation/structural.js";
import { groupAt } from "./helpers.js";

const LONG_TITLE =
	"Cosas que guardas en el cajón de la cocina y nunca vuelves a usar";

function withTitle(category: string, tiles: TileKind) {
	const candidate = structuredClone(
		tiles === "text"
			? SAMPLE_ARCHITECT_OUTPUT
			: SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT,
	);
	groupAt(candidate, 2).category = category;
	return candidate;
}

function withEntry(entry: string) {
	const candidate = structuredClone(SAMPLE_ARCHITECT_OUTPUT);
	groupAt(candidate, 0).words[0] = entry;
	return fitIssues(candidate, "text");
}

describe("fitIssues", () => {
	it.each<TileKind>(["text", "pictogram"])(
		"rejects a category of three lines on a %s puzzle, and says how long it may be",
		(tiles) => {
			const { ok, issues } = validateStructure(withTitle(LONG_TITLE, tiles), {
				tiles,
			});
			expect(ok).toBe(false);
			expect(issues).toEqual([
				{
					code: "text-too-long",
					difficulty: "blue",
					message: `Category "${LONG_TITLE}" (blue) takes 3 lines on a small phone, and only 2 fit. Say the same in about 40 characters.`,
				},
			]);
			// Two lines.
			const short = withTitle("Cosas del cajón que nunca usas en casa", tiles);
			expect(fitIssues(short, tiles)).toEqual([]);
		},
	);

	it("rejects an entry that runs under the bulb of a marked tile or has four lines, and no other", () => {
		expect(withEntry("Pintar la pared")[0]).toMatchObject({
			code: "text-too-long",
			words: ["Pintar la pared"],
		});
		expect(withEntry("Sal de mar gruesa molida")).toHaveLength(1);
		// Three lines with a short first one, two lines, and one long word, which its tile shrinks.
		for (const entry of [
			"Pan tostado dulce",
			"Pan de muerto",
			"Electrodoméstico",
		])
			expect(withEntry(entry)).toEqual([]);
	});

	it("finds room for every published puzzle, as the smoke test does", async () => {
		const { puzzles } = await readExistingPuzzles(
			path.join(REPO_ROOT, "puzzles"),
		);
		expect(puzzles.length).toBeGreaterThan(0);
		// Only the numbers: the texts would give the puzzles away in a public log.
		const tooLong = puzzles
			.filter((puzzle) => fitIssues(puzzle, puzzle.tiles).length > 0)
			.map(({ id }) => id);
		expect(tooLong).toEqual([]);
	});
});
