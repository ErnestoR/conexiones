import { describe, expect, it } from "vitest";
import type { Puzzle } from "~/data/schema";
import {
	clearSelection,
	createGame,
	type GameState,
	submitGuess,
	toggleWord,
} from "~/game/engine";
import { pictogramPuzzle, testPuzzle } from "~/game/fixtures";
import { guessHeard } from "./announcements";

/** What is heard after each of these guesses. */
function heard(puzzle: Puzzle, guesses: readonly (readonly string[])[]) {
	let state: GameState = createGame(puzzle);
	return guesses.map((guess) => {
		const { state: next, outcome } = submitGuess(
			guess.reduce(toggleWord, clearSelection(state)),
		);
		state = next;
		return guessHeard(outcome, next);
	});
}

describe("what a screen reader hears after a guess", () => {
	const [{ words: fossils }, { words: fencing }, ...others] = testPuzzle.groups;

	it("the result and the mistakes left, in one go", () => {
		const almost = [...fossils.slice(0, 3), fencing[0] as string];
		const two = [...fossils.slice(0, 2), ...fencing.slice(0, 2)];
		expect(heard(testPuzzle, [almost, almost, two, fencing])).toEqual([
			"¡Casi! Errores restantes: 3.",
			"Ya lo intentaste.",
			"No es un grupo. Errores restantes: 2.",
			"Grupo resuelto: Esgrima. Florete, Sable, Careta, Estocada.",
		]);
	});

	it("the end after the last mistake, also when three were right", () => {
		const guesses = [
			...fencing.slice(0, 2),
			...others.map((g) => g.words[0]),
		].map((outsider) => [...fossils.slice(0, 3), outsider]);
		expect(heard(testPuzzle, guesses).at(-1)).toBe(
			"Fin de la partida: ya no te quedan errores. Estos son los grupos.",
		);
	});

	it("the names of the pictures, once their group is solved", () => {
		const { category, words } = pictogramPuzzle.groups[0];
		const names = words.map((glyph) => pictogramPuzzle.labels[glyph]);
		expect(heard(pictogramPuzzle, [words])).toEqual([
			`Grupo resuelto: ${category}. ${names.join(", ")}.`,
		]);
	});
});
