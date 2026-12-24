import { describe, expect, it } from "vitest";
import {
	allWords,
	board,
	clearSelection,
	createGame,
	type GameState,
	guessDifficulties,
	mistakesLeft,
	raiseToTopRow,
	restoreGame,
	savedGameFits,
	seededRng,
	shuffleBoard,
	solvedGroups,
	status,
	submitGuess,
	toggleWord,
	unsolvedGroups,
} from "./engine";
import { pictogramPuzzle, testPuzzle } from "./fixtures";

const fresh = () => createGame(testPuzzle);

function select(state: GameState, words: string[]): GameState {
	return words.reduce((s, w) => toggleWord(s, w), clearSelection(state));
}

function guess(state: GameState, words: string[]) {
	return submitGuess(select(state, words));
}

describe("createGame", () => {
	it("places all 16 words on the board in the order the puzzle gives", () => {
		const state = fresh();
		expect(board(state)).toHaveLength(16);
		expect(board(state)).toEqual(testPuzzle.words);
		expect([...board(state)].sort()).toEqual([...allWords(testPuzzle)].sort());
		expect(state.selected).toEqual([]);
		expect(status(state)).toBe("playing");
		expect(mistakesLeft(state)).toBe(4);
	});
});

describe("selection", () => {
	it("toggles words and caps the selection at four", () => {
		let state = toggleWord(fresh(), "Pera");
		expect(state.selected).toEqual(["Pera"]);
		state = toggleWord(state, "Pera");
		expect(state.selected).toEqual([]);
		state = select(state, ["Pera", "Uva", "Rojo", "Oro"]);
		expect(toggleWord(state, "Marte").selected).toEqual([
			"Pera",
			"Uva",
			"Rojo",
			"Oro",
		]);
	});

	it("ignores words that are not on the board", () => {
		const state = toggleWord(fresh(), "Plátano");
		expect(state.selected).toEqual([]);
	});

	it("clears the selection", () => {
		const state = select(fresh(), ["Pera", "Uva"]);
		expect(clearSelection(state).selected).toEqual([]);
	});

	it("shuffles the board without changing its words", () => {
		const state = fresh();
		const shuffled = shuffleBoard(state, seededRng(7));
		expect([...board(shuffled)].sort()).toEqual([...board(state)].sort());
		expect(board(shuffled)).not.toEqual(board(state));
	});
});

describe("submitGuess", () => {
	it("does nothing without four selected words", () => {
		const state = select(fresh(), ["Pera", "Uva", "Mango"]);
		const { state: next, outcome } = submitGuess(state);
		expect(next).toBe(state);
		expect(outcome.kind).toBe("wrong");
		expect(next.guesses).toHaveLength(0);
	});

	it("solves a group and removes its words from the board", () => {
		const { state, outcome } = guess(fresh(), [
			"Pera",
			"Uva",
			"Mango",
			"Manzana",
		]);
		expect(outcome).toMatchObject({
			kind: "correct",
			group: { category: "Frutas" },
			status: "playing",
		});
		expect(solvedGroups(state).map((g) => g.category)).toEqual(["Frutas"]);
		expect(board(state)).toHaveLength(12);
		expect(board(state)).not.toContain("Pera");
		expect(state.selected).toEqual([]);
		expect(mistakesLeft(state)).toBe(4);
	});

	it("raises a solved group to the first row and leaves the displaced words in its old places", () => {
		// Row one is Rojo, Oro, Pera, Marte. Pera stays; Uva, Manzana and Mango
		// take the slots of Rojo, Oro and Marte, which move to where those came from.
		const before = fresh();
		const { state } = guess(before, ["Pera", "Uva", "Mango", "Manzana"]);
		expect(board(state)).toEqual([
			"Rojo",
			"Plata",
			"Verde",
			"Venus",
			"Oro",
			"Azul",
			"Cobre",
			"Tierra",
			"Negro",
			"Marte",
			"Júpiter",
			"Hierro",
		]);
		expect(board(state)).toEqual(
			raiseToTopRow(board(before), ["Pera", "Uva", "Mango", "Manzana"]).slice(
				4,
			),
		);
		expect([...state.order].sort()).toEqual([...before.order].sort());
	});

	it("reports one away when three of four words share a group", () => {
		const { state, outcome } = guess(fresh(), ["Pera", "Uva", "Mango", "Rojo"]);
		expect(outcome).toEqual({ kind: "one-away", status: "playing" });
		expect(mistakesLeft(state)).toBe(3);
		expect(board(state)).toHaveLength(16);
		expect(state.selected).toEqual(["Pera", "Uva", "Mango", "Rojo"]);
	});

	it("reports a plain wrong guess", () => {
		const { state, outcome } = guess(fresh(), ["Pera", "Uva", "Rojo", "Oro"]);
		expect(outcome).toEqual({ kind: "wrong", status: "playing" });
		expect(mistakesLeft(state)).toBe(3);
		expect(state.selected).toEqual(["Pera", "Uva", "Rojo", "Oro"]);
		expect(board(state)).toEqual(testPuzzle.words);
	});

	it("lets the player adjust the kept selection after a wrong guess", () => {
		const { state } = guess(fresh(), ["Pera", "Uva", "Mango", "Rojo"]);
		expect(toggleWord(state, "Rojo").selected).toEqual([
			"Pera",
			"Uva",
			"Mango",
		]);
		expect(toggleWord(state, "Manzana").selected).toEqual([
			"Pera",
			"Uva",
			"Mango",
			"Rojo",
		]);
		expect(clearSelection(state).selected).toEqual([]);
		expect(submitGuess(state).outcome).toEqual({ kind: "repeat" });
	});

	it("rejects a repeated guess without spending a mistake", () => {
		const first = guess(fresh(), ["Pera", "Uva", "Rojo", "Oro"]).state;
		const { state, outcome } = guess(first, ["Oro", "Rojo", "Uva", "Pera"]);
		expect(outcome).toEqual({ kind: "repeat" });
		expect(state.guesses).toHaveLength(1);
		expect(mistakesLeft(state)).toBe(3);
		expect(state.selected).toEqual(["Oro", "Rojo", "Uva", "Pera"]);
	});

	it("wins after all four groups are solved", () => {
		let state = fresh();
		for (const group of testPuzzle.groups)
			state = guess(state, [...group.words]).state;
		expect(status(state)).toBe("won");
		expect(board(state)).toEqual([]);
		expect(unsolvedGroups(state)).toEqual([]);
	});

	it("loses after four mistakes and lists the unsolved groups easiest first", () => {
		let state = guess(fresh(), ["Oro", "Plata", "Cobre", "Hierro"]).state;
		const wrongGuesses = [
			["Pera", "Uva", "Rojo", "Marte"],
			["Pera", "Uva", "Verde", "Venus"],
			["Pera", "Uva", "Azul", "Tierra"],
			["Pera", "Uva", "Negro", "Júpiter"],
		];
		for (const words of wrongGuesses) {
			expect(status(state)).toBe("playing");
			state = guess(state, words).state;
		}
		expect(status(state)).toBe("lost");
		expect(state.selected).toEqual([]);
		expect(mistakesLeft(state)).toBe(0);
		expect(unsolvedGroups(state).map((g) => g.category)).toEqual([
			"Frutas",
			"Colores",
			"Planetas",
		]);
		expect(toggleWord(state, "Pera").selected).toEqual([]);
		expect(submitGuess(state).outcome).toEqual({
			kind: "wrong",
			status: "lost",
		});
	});

	it("maps each guess to the difficulties of its words for the share grid", () => {
		let state = guess(fresh(), ["Pera", "Uva", "Mango", "Oro"]).state;
		state = guess(state, ["Rojo", "Verde", "Azul", "Negro"]).state;
		expect(guessDifficulties(state)).toEqual([
			["yellow", "yellow", "yellow", "purple"],
			["green", "green", "green", "green"],
		]);
	});
});

describe("raiseToTopRow", () => {
	const row = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"];

	it("swaps each raised word with the word it displaces, keeping everything else in place", () => {
		expect(raiseToTopRow(row, ["f", "k", "c", "i"])).toEqual([
			"f",
			"i",
			"c",
			"k",
			"e",
			"a",
			"g",
			"h",
			"b",
			"j",
			"d",
			"l",
		]);
	});

	it("leaves a board alone when the raised words already fill the first row", () => {
		expect(raiseToTopRow(row, ["d", "c", "b", "a"])).toEqual(row);
	});

	it("ignores words that are not on the board", () => {
		expect(raiseToTopRow(row, ["z", "e"])).toEqual([
			"e",
			"b",
			"c",
			"d",
			"a",
			"f",
			"g",
			"h",
			"i",
			"j",
			"k",
			"l",
		]);
	});
});

describe("restoreGame", () => {
	it("rebuilds solved groups and mistakes from saved guesses", () => {
		const played = guess(
			guess(fresh(), ["Pera", "Uva", "Mango", "Manzana"]).state,
			["Rojo", "Oro", "Marte", "Venus"],
		).state;
		const restored = restoreGame(testPuzzle, {
			order: played.order,
			guesses: played.guesses,
			tips: played.tips,
		});
		expect(board(restored)).toEqual(board(played));
		expect(solvedGroups(restored).map((g) => g.category)).toEqual(["Frutas"]);
		expect(mistakesLeft(restored)).toBe(3);
		expect(restored.selected).toEqual([]);
	});

	it("starts fresh when the saved data does not match the puzzle", () => {
		const restored = restoreGame(testPuzzle, {
			order: ["Pera"],
			guesses: [["Pera", "Uva", "Mango", "Banana"]],
			tips: ["yellow"],
		});
		expect(board(restored)).toEqual(testPuzzle.words);
		expect(restored.guesses).toEqual([]);
		expect(restored.tips).toEqual([]);
		const duplicated = restoreGame(testPuzzle, {
			order: testPuzzle.words,
			guesses: [["Pera", "Pera", "Uva", "Mango"]],
			tips: [],
		});
		expect(duplicated.guesses).toEqual([]);
	});
});

describe("savedGameFits", () => {
	const finished = {
		order: testPuzzle.words,
		guesses: testPuzzle.groups.map((g) => g.words),
		tips: [],
	};

	it("accepts a save of the same words, even if the puzzle's texts were corrected since", () => {
		expect(savedGameFits(testPuzzle, finished)).toBe(true);
		expect(savedGameFits({ ...testPuzzle, difficulty: "hard" }, finished)).toBe(
			true,
		);
		const groups = testPuzzle.groups.map((g) => ({ ...g, clue: "Otra." }));
		expect(
			savedGameFits({ ...testPuzzle, groups } as typeof testPuzzle, finished),
		).toBe(true);
	});

	it("rejects a finished save of another puzzle that had the same number", () => {
		const replacement = { ...pictogramPuzzle, id: testPuzzle.id };
		expect(savedGameFits(replacement, finished)).toBe(false);
		expect(restoreGame(replacement, finished).guesses).toEqual([]);
	});

	it("rejects a save that shares all but one word", () => {
		const order = testPuzzle.words.map((w) => (w === "Oro" ? "Zinc" : w));
		expect(savedGameFits(testPuzzle, { order, guesses: [] })).toBe(false);
	});
});
