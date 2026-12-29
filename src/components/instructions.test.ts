import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { demoFor } from "~/data/demos";
import type { Puzzle } from "~/data/schema";
import { pictogramPuzzle, testPuzzle } from "~/game/fixtures";
import { HelpPanel } from "./HelpPanel";
import { TipList } from "./TipList";
import { tutorialScenes } from "./tutorialScenes";

const kids = { audience: "kids", difficulty: "easy" } as const;
const WORDS = /palabra/i;
const PICTURES = /imagen|imágenes|pictograma|dibujo/i;

/** Everything that the tutorial says and shows in writing. */
function tutorial(puzzle: Puzzle): string[] {
	const { groups } = demoFor(puzzle).puzzle;
	return [
		...tutorialScenes(puzzle).flatMap((s) => [s.title, s.text, s.heard]),
		...groups.flatMap(({ category, clue }) => [category, clue]),
	];
}

/** The help, the tutorial and the pair tip of a puzzle, as text. */
function instructions(puzzle: Puzzle): string {
	const [a, b] = puzzle.groups[0].words;
	return [
		createElement(HelpPanel, { puzzle }),
		createElement(TipList, { puzzle, tips: [{ kind: "pair", words: [a, b] }] }),
	]
		.map((element) => renderToStaticMarkup(element).replace(/<[^>]*>/g, ""))
		.concat(tutorial(puzzle))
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
