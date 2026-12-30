import { describe, expect, it } from "vitest";
import type { Difficulty, Puzzle } from "~/data/schema";
import {
	clearSelection,
	createGame,
	type GameState,
	mistakesLeft,
	restoreGame,
	status,
	submitGuess,
	toggleWord,
} from "./engine";
import { pictogramPuzzle, testPuzzle } from "./fixtures";
import { askTip, shownTips, tipPair, tipsLeft } from "./tips";

const [yellow, green, blue, purple] = testPuzzle.groups;

function guess(state: GameState, words: readonly string[]): GameState {
	return submitGuess(
		words.reduce((s, w) => toggleWord(s, w), clearSelection(state)),
	).state;
}
const tip = (state: GameState, times = 1): GameState =>
	Array.from({ length: times }).reduce<GameState>((s) => askTip(s), state);
const kinds = (state: GameState) => shownTips(state).map((t) => t.kind);

const clueOf = (group: { clue: string }) => ({
	kind: "clue",
	clue: group.clue,
});
const categoryOf = (group: { category: string }) => ({
	kind: "category",
	category: group.category,
});

/** Four wrong guesses, none repeated. */
const WRONG = ["Florete", "Sable", "Careta", "Estocada"].map((word, i) => [
	"Trilobite",
	"Amonite",
	word,
	blue.words[i] as string,
]);

describe("the three tips", () => {
	it("come in order and stay: the clue, the pair, the category", () => {
		const none = createGame(testPuzzle);
		expect(shownTips(none)).toEqual([]);
		expect(tipsLeft(none)).toBe(3);

		const one = tip(none);
		expect(shownTips(one)).toEqual([clueOf(yellow)]);
		expect(tipsLeft(one)).toBe(2);

		const two = tip(one);
		expect(kinds(two)).toEqual(["clue", "pair"]);

		const three = tip(two);
		expect(kinds(three)).toEqual(["clue", "pair", "category"]);
		expect(shownTips(three)[2]).toEqual(categoryOf(yellow));
		expect(tipsLeft(three)).toBe(0);
	});

	it("run out: a fourth changes nothing", () => {
		const spent = tip(createGame(testPuzzle), 3);
		expect(askTip(spent)).toBe(spent);
	});

	it("cost no mistake and leave the board and the selection alone", () => {
		const before = toggleWord(createGame(testPuzzle), "Trilobite");
		const after = tip(before, 3);
		expect({ ...after, tips: [] }).toEqual(before);
		expect(mistakesLeft(after)).toBe(4);
	});
});

describe("the group a tip is about", () => {
	it("is the easiest one not solved, whatever was solved before", () => {
		const cases: [readonly { words: readonly string[] }[], Difficulty][] = [
			[[], "yellow"],
			[[green, purple], "yellow"],
			[[yellow], "green"],
			[[yellow, green], "blue"],
			[[green, blue, yellow], "purple"],
		];
		for (const [solved, expected] of cases) {
			const state = solved.reduce(
				(s, g) => guess(s, g.words),
				createGame(testPuzzle),
			);
			expect(askTip(state).tips).toEqual([expected]);
		}
	});

	it("keeps its tips while others are solved, and takes them away once solved", () => {
		const one = tip(createGame(testPuzzle));
		const other = guess(one, blue.words);
		expect(shownTips(other)).toEqual([clueOf(yellow)]);
		const solved = guess(other, yellow.words);
		expect(shownTips(solved)).toEqual([]);
		expect(tipsLeft(solved)).toBe(2);
	});

	it("changes with the next tip once it is solved, and the order goes on", () => {
		const solved = guess(tip(createGame(testPuzzle)), yellow.words);
		const two = tip(solved);
		expect(shownTips(two)).toEqual([
			{ kind: "pair", words: tipPair(testPuzzle, green) },
		]);
		const three = tip(guess(two, green.words));
		expect(shownTips(three)).toEqual([categoryOf(blue)]);
		expect(three.tips).toEqual(["yellow", "green", "blue"]);
	});

	it("stays the same after a wrong guess", () => {
		const one = guess(tip(createGame(testPuzzle)), WRONG[0] as string[]);
		expect(shownTips(tip(one))[0]).toEqual(clueOf(yellow));
		expect(mistakesLeft(one)).toBe(3);
	});
});

describe("after the game", () => {
	it("no tip is given or shown, won or lost, and the used ones still count", () => {
		const start = tip(createGame(testPuzzle));
		const won = testPuzzle.groups.reduce((s, g) => guess(s, g.words), start);
		const lost = WRONG.reduce(guess, start);
		expect(status(won)).toBe("won");
		expect(status(lost)).toBe("lost");
		for (const over of [won, lost]) {
			expect(askTip(over)).toBe(over);
			expect(shownTips(over)).toEqual([]);
			expect(over.tips).toHaveLength(1);
		}
	});
});

describe("the pair", () => {
	const withDecoys = (...decoys: string[][]): Puzzle => ({
		...testPuzzle,
		misdirections: decoys.map((words) => ({
			apparentCategory: "distractor",
			words,
			type: "near-miss",
			explanation: "distractor de pruebas",
		})),
	});

	it("is two words of the group, the first two when no decoy joins them", () => {
		expect(tipPair(withDecoys(), yellow)).toEqual(["Ámbar", "Trilobite"]);
		expect(
			tipPair(withDecoys(["Ámbar", "Florete", "Estalactita"]), yellow),
		).toEqual(["Ámbar", "Trilobite"]);
	});

	it("skips two words that a decoy also joins", () => {
		expect(
			tipPair(withDecoys(["Trilobite", "Florete", "Ámbar"]), yellow),
		).toEqual(["Ámbar", "Amonite"]);
		expect(
			tipPair(
				withDecoys(["Ámbar", "Trilobite", "Amonite"], ["Estrato", "Ámbar"]),
				yellow,
			),
		).toEqual(["Trilobite", "Estrato"]);
	});

	it("falls back to the first two when decoys join every pair", () => {
		expect(tipPair(withDecoys([...yellow.words]), yellow)).toEqual([
			"Ámbar",
			"Trilobite",
		]);
	});

	it("is the same in every game, however the board is shuffled", () => {
		const shuffled = {
			...createGame(testPuzzle),
			order: [...testPuzzle.words].reverse(),
		};
		expect(shownTips(tip(shuffled, 2))).toEqual(
			shownTips(tip(createGame(testPuzzle), 2)),
		);
	});

	it("is two glyphs on a pictogram puzzle", () => {
		expect(shownTips(tip(createGame(pictogramPuzzle), 2))[1]).toEqual({
			kind: "pair",
			words: ["🌑", "🌓"],
		});
	});
});

describe("a restored game", () => {
	it("shows the same tips and has the same number left", () => {
		const played = guess(tip(createGame(testPuzzle), 2), green.words);
		const { order, guesses, tips } = played;
		const restored = restoreGame(testPuzzle, { order, guesses, tips });
		expect(shownTips(restored)).toEqual(shownTips(played));
		expect(tipsLeft(restored)).toBe(1);
	});
});
