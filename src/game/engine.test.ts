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
		let state = toggleWord(fresh(), "Trilobite");
		expect(state.selected).toEqual(["Trilobite"]);
		state = toggleWord(state, "Trilobite");
		expect(state.selected).toEqual([]);
		state = select(state, ["Trilobite", "Amonite", "Florete", "Acta"]);
		expect(toggleWord(state, "Estalactita").selected).toEqual([
			"Trilobite",
			"Amonite",
			"Florete",
			"Acta",
		]);
	});

	it("ignores words that are not on the board", () => {
		const state = toggleWord(fresh(), "Plátano");
		expect(state.selected).toEqual([]);
	});

	it("clears the selection", () => {
		const state = select(fresh(), ["Trilobite", "Amonite"]);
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
		const state = select(fresh(), ["Trilobite", "Amonite", "Estrato"]);
		const { state: next, outcome } = submitGuess(state);
		expect(next).toBe(state);
		expect(outcome.kind).toBe("wrong");
		expect(next.guesses).toHaveLength(0);
	});

	it("solves a group and removes its words from the board", () => {
		const { state, outcome } = guess(fresh(), [
			"Trilobite",
			"Amonite",
			"Estrato",
			"Ámbar",
		]);
		expect(outcome).toMatchObject({
			kind: "correct",
			group: { category: "Fósiles" },
			status: "playing",
		});
		expect(solvedGroups(state).map((g) => g.category)).toEqual(["Fósiles"]);
		expect(board(state)).toHaveLength(12);
		expect(board(state)).not.toContain("Trilobite");
		expect(state.selected).toEqual([]);
		expect(mistakesLeft(state)).toBe(4);
	});

	it("raises a solved group to the first row and leaves the displaced words in its old places", () => {
		// Row one is Florete, Acta, Trilobite, Estalactita. Trilobite stays; Amonite, Ámbar and Estrato
		// take the slots of Florete, Acta and Estalactita, which move to where those came from.
		const before = fresh();
		const { state } = guess(before, [
			"Trilobite",
			"Amonite",
			"Estrato",
			"Ámbar",
		]);
		expect(board(state)).toEqual([
			"Florete",
			"Fedatario",
			"Sable",
			"Gruta",
			"Acta",
			"Careta",
			"Escritura",
			"Murciélago",
			"Estocada",
			"Estalactita",
			"Galería",
			"Protocolo",
		]);
		expect(board(state)).toEqual(
			raiseToTopRow(board(before), [
				"Trilobite",
				"Amonite",
				"Estrato",
				"Ámbar",
			]).slice(4),
		);
		expect([...state.order].sort()).toEqual([...before.order].sort());
	});

	it("reports one away when three of four words share a group", () => {
		const { state, outcome } = guess(fresh(), [
			"Trilobite",
			"Amonite",
			"Estrato",
			"Florete",
		]);
		expect(outcome).toEqual({ kind: "one-away", status: "playing" });
		expect(mistakesLeft(state)).toBe(3);
		expect(board(state)).toHaveLength(16);
		expect(state.selected).toEqual([
			"Trilobite",
			"Amonite",
			"Estrato",
			"Florete",
		]);
	});

	it("reports a plain wrong guess", () => {
		const { state, outcome } = guess(fresh(), [
			"Trilobite",
			"Amonite",
			"Florete",
			"Acta",
		]);
		expect(outcome).toEqual({ kind: "wrong", status: "playing" });
		expect(mistakesLeft(state)).toBe(3);
		expect(state.selected).toEqual(["Trilobite", "Amonite", "Florete", "Acta"]);
		expect(board(state)).toEqual(testPuzzle.words);
	});

	it("lets the player adjust the kept selection after a wrong guess", () => {
		const { state } = guess(fresh(), [
			"Trilobite",
			"Amonite",
			"Estrato",
			"Florete",
		]);
		expect(toggleWord(state, "Florete").selected).toEqual([
			"Trilobite",
			"Amonite",
			"Estrato",
		]);
		expect(toggleWord(state, "Ámbar").selected).toEqual([
			"Trilobite",
			"Amonite",
			"Estrato",
			"Florete",
		]);
		expect(clearSelection(state).selected).toEqual([]);
		expect(submitGuess(state).outcome).toEqual({ kind: "repeat" });
	});

	it("rejects a repeated guess without spending a mistake", () => {
		const first = guess(fresh(), [
			"Trilobite",
			"Amonite",
			"Florete",
			"Acta",
		]).state;
		const { state, outcome } = guess(first, [
			"Acta",
			"Florete",
			"Amonite",
			"Trilobite",
		]);
		expect(outcome).toEqual({ kind: "repeat" });
		expect(state.guesses).toHaveLength(1);
		expect(mistakesLeft(state)).toBe(3);
		expect(state.selected).toEqual(["Acta", "Florete", "Amonite", "Trilobite"]);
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
		let state = guess(fresh(), [
			"Acta",
			"Fedatario",
			"Escritura",
			"Protocolo",
		]).state;
		const wrongGuesses = [
			["Trilobite", "Amonite", "Florete", "Estalactita"],
			["Trilobite", "Amonite", "Sable", "Gruta"],
			["Trilobite", "Amonite", "Careta", "Murciélago"],
			["Trilobite", "Amonite", "Estocada", "Galería"],
		];
		for (const words of wrongGuesses) {
			expect(status(state)).toBe("playing");
			state = guess(state, words).state;
		}
		expect(status(state)).toBe("lost");
		expect(state.selected).toEqual([]);
		expect(mistakesLeft(state)).toBe(0);
		expect(unsolvedGroups(state).map((g) => g.category)).toEqual([
			"Fósiles",
			"Esgrima",
			"Cuevas",
		]);
		expect(toggleWord(state, "Trilobite").selected).toEqual([]);
		expect(submitGuess(state).outcome).toEqual({
			kind: "wrong",
			status: "lost",
		});
	});

	it("maps each guess to the difficulties of its words for the share grid", () => {
		let state = guess(fresh(), [
			"Trilobite",
			"Amonite",
			"Estrato",
			"Acta",
		]).state;
		state = guess(state, ["Florete", "Sable", "Careta", "Estocada"]).state;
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
			guess(fresh(), ["Trilobite", "Amonite", "Estrato", "Ámbar"]).state,
			["Florete", "Acta", "Estalactita", "Gruta"],
		).state;
		const restored = restoreGame(testPuzzle, {
			order: played.order,
			guesses: played.guesses,
			tips: played.tips,
		});
		expect(board(restored)).toEqual(board(played));
		expect(solvedGroups(restored).map((g) => g.category)).toEqual(["Fósiles"]);
		expect(mistakesLeft(restored)).toBe(3);
		expect(restored.selected).toEqual([]);
	});

	it("starts fresh when the saved data does not match the puzzle", () => {
		const restored = restoreGame(testPuzzle, {
			order: ["Trilobite"],
			guesses: [["Trilobite", "Amonite", "Estrato", "Banana"]],
			tips: ["yellow"],
		});
		expect(board(restored)).toEqual(testPuzzle.words);
		expect(restored.guesses).toEqual([]);
		expect(restored.tips).toEqual([]);
		const duplicated = restoreGame(testPuzzle, {
			order: testPuzzle.words,
			guesses: [["Trilobite", "Trilobite", "Amonite", "Estrato"]],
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
		const order = testPuzzle.words.map((w) => (w === "Acta" ? "Zinc" : w));
		expect(savedGameFits(testPuzzle, { order, guesses: [] })).toBe(false);
	});
});
