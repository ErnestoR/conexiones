import { describe, expect, it } from "vitest";
import { createGame, submitGuess, toggleWord } from "~/game/engine";
import { clueIssues } from "./clues";
import { DEMOS } from "./demos";
import { contentIssues, normalizeWord } from "./puzzleFile";
import { kidsPuzzles, puzzles } from "./puzzles";
import { type Puzzle, pictogramLabels } from "./schema";

const demos = [
	["words", DEMOS.ordinary.text],
	["pictures", DEMOS.ordinary.pictogram],
	["kids words", DEMOS.kids.text],
	["kids pictures", DEMOS.kids.pictogram],
] as const;

/** A group's entries as a player thinks of them: a picture is its name. */
function named(puzzle: Puzzle, words: readonly string[]): string[] {
	const labels = pictogramLabels(puzzle);
	return words.map((word) => normalizeWord(labels?.[word] ?? word));
}

describe.each(demos)("the demo with %s", (_, { puzzle, kinds, trap }) => {
	const [, , blue, purple] = puzzle.groups;
	const wrong = puzzle.misdirections[0]?.words ?? [];

	it("follows the rules of the puzzles", () => {
		const labels = Object.entries(pictogramLabels(puzzle) ?? {});
		const misdirections = [{ apparentCategory: trap, words: wrong }];
		expect(contentIssues({ ...puzzle, misdirections, labels })).toEqual([]);
		const entries = [...blue.words, ...named(puzzle, blue.words)];
		expect(clueIssues(blue.clue, { category: blue.category, entries })).toEqual(
			[],
		);
	});

	it("has four kinds of groups", () => {
		expect(new Set(kinds.map(({ name }) => name)).size).toBe(4);
	});

	it("gets a guess wrong by one", () => {
		expect(wrong.filter((word) => blue.words.includes(word))).toHaveLength(3);
		expect(wrong.filter((word) => purple.words.includes(word))).toHaveLength(1);
		const guess = wrong.reduce(toggleWord, createGame(puzzle));
		expect(submitGuess(guess).outcome.kind).toBe("one-away");
	});

	// Puzzles are added all the time: when a new one is like a demo, it is the demo that has to change.
	it("gives away no group of a real puzzle", () => {
		const alike = [...puzzles, ...kidsPuzzles].flatMap((real) =>
			real.groups.flatMap((group) => {
				const theirs = new Set(named(real, group.words));
				return puzzle.groups.flatMap((own) => {
					const same = named(puzzle, own.words).filter((w) => theirs.has(w));
					return same.length > 2 ||
						normalizeWord(own.category) === normalizeWord(group.category)
						? [
								`change the ${own.difficulty} group of this demo: a group of puzzle #${real.id} is like it`,
							]
						: [];
				});
			}),
		);
		expect(alike).toEqual([]);
	});
});
