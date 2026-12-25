import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Puzzle } from "~/data/schema";
import { pictogramPuzzle, testPuzzle } from "~/game/fixtures";
import { entryName } from "./entryName";
import { HelpPanel } from "./HelpPanel";
import { KidsHelp } from "./KidsHelp";
import { TipList } from "./TipList";

const kids = { audience: "kids", difficulty: "easy" } as const;
const WORDS = /palabra/i;
const PICTURES = /imagen|imágenes|pictograma|dibujo/i;

/** The help and the pair tip of a puzzle, as text. */
function instructions(puzzle: Puzzle): string {
	const ref = null;
	const entries = entryName(puzzle);
	const [a, b] = puzzle.groups[0].words;
	return [
		puzzle.audience
			? createElement(KidsHelp, { entries, ref })
			: createElement(HelpPanel, { tiles: puzzle.tiles, ref }),
		createElement(TipList, { puzzle, tips: [{ kind: "pair", words: [a, b] }] }),
	]
		.map((element) => renderToStaticMarkup(element).replace(/<[^>]*>/g, ""))
		.join("\n");
}

describe("the instructions", () => {
	it.each([
		["the ordinary game", testPuzzle],
		["the kids section", { ...testPuzzle, ...kids }],
	])("talk about words on a text puzzle of %s", (_, puzzle) => {
		expect(instructions(puzzle)).toMatch(WORDS);
		expect(instructions(puzzle)).not.toMatch(PICTURES);
	});

	it.each([
		["the ordinary game", pictogramPuzzle, /cuatro imágenes/],
		["the kids section", { ...pictogramPuzzle, ...kids }, /cuatro dibujos/],
	])("talk about pictures on a pictogram puzzle of %s", (_, puzzle, named) => {
		expect(instructions(puzzle)).toMatch(named);
		expect(instructions(puzzle)).not.toMatch(WORDS);
	});
});
