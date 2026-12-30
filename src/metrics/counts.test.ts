import { describe, expect, it } from "vitest";
import { isKids, type Puzzle, puzzleType } from "~/data/schema";
import { createGame, type GameState } from "~/game/engine";
import { pictogramPuzzle, testPuzzle } from "~/game/fixtures";
import { readPuzzles } from "../../scripts/puzzle-plugin";
import {
	type Count,
	countUrl,
	finishCounts,
	pageCount,
	startCounts,
} from "./counts";

const medium: Puzzle = { ...testPuzzle, difficulty: "medium" };
const hard: Puzzle = { ...testPuzzle, difficulty: "hard" };
const kids: Puzzle = { ...testPuzzle, audience: "kids" };

/** The game after so many tips, won, or lost, or halfway. */
function played(
	puzzle: Puzzle,
	result: "won" | "lost" | "playing",
	tips = 0,
): GameState {
	const [a, b, c, d] = puzzle.groups.map(({ words }) => words);
	const wrong = [a, b, c, d].map((words, i, all) => [
		...(words as string[]).slice(0, 3),
		(all[(i + 1) % 4] as string[])[0] as string,
	]);
	const right = [a, b, c, d] as string[][];
	return {
		...createGame(puzzle),
		guesses: { won: right, lost: wrong, playing: right.slice(0, 2) }[result],
		tips: (["yellow", "yellow", "yellow"] as const).slice(0, tips),
	};
}

const names = (counts: readonly Count[]) => counts.map(({ name }) => name);

describe("the pages that count", () => {
	it("are three, without a puzzle's number", () => {
		expect(pageCount("/")?.name).toBe("/");
		expect(pageCount("/archivo")?.name).toBe("/archivo");
		expect(pageCount("/rompecabezas/$id")?.name).toBe("/rompecabezas");
	});

	it("are none of the kids section, nor the one about privacy or one that does not exist", () => {
		for (const route of [
			"/ninos/",
			"/ninos/$id",
			"/ninos/dias",
			"/privacidad",
			"__root__",
		])
			expect(pageCount(route)).toBeUndefined();
		expect(pageCount(undefined)).toBeUndefined();
	});
});

describe("a puzzle", () => {
	it.each([
		[testPuzzle, "easy"],
		[medium, "medium"],
		[hard, "hard"],
		[pictogramPuzzle, "pictogram"],
	])("counts its start and its end by type", (puzzle, type) => {
		expect(names(startCounts(puzzle))).toEqual(["play", `${type}-started`]);
		expect(names(finishCounts(played(puzzle, "won")))).toEqual([`${type}-won`]);
		expect(names(finishCounts(played(puzzle, "lost")))).toEqual([
			`${type}-lost`,
		]);
	});

	it.each([0, 1, 2, 3])("says that it ended with %i tips", (tips) => {
		for (const result of ["won", "lost"] as const) {
			const [end, helped, ...more] = finishCounts(played(hard, result, tips));
			expect(end).toMatchObject({
				name: `hard-${result}`,
				detail: `tips-${tips}`,
			});
			expect(helped?.name).toBe(tips > 0 ? "hard-tips" : undefined);
			expect(more).toEqual([]);
		}
	});

	it("counts every time, and who plays once a visit", () => {
		const [play, started] = startCounts(testPuzzle);
		expect(play?.everyTime).toBeUndefined();
		expect(started?.everyTime).toBe(true);
		for (const count of finishCounts(played(testPuzzle, "won", 2)))
			expect(count.everyTime).toBe(true);
	});

	it("does not end before it is over", () => {
		expect(finishCounts(played(testPuzzle, "playing", 3))).toEqual([]);
	});

	it("counts nothing for kids", () => {
		expect(startCounts(kids)).toEqual([]);
		expect(finishCounts(played(kids, "won", 1))).toEqual([]);
		expect(finishCounts(played(kids, "lost"))).toEqual([]);
	});
});

describe("what is sent", () => {
	it("is in GoatCounter's parameters", () => {
		const [end] = finishCounts(played(testPuzzle, "lost", 2));
		expect(countUrl(end as Count)).toBe(
			"https://ernestor.goatcounter.com/count?p=easy-lost&t=F%C3%A1cil%3A+fallidos&e=true&ns=true&r=tips-2",
		);
		expect(countUrl(pageCount("/") as Count)).toBe(
			"https://ernestor.goatcounter.com/count?p=%2F&t=Hoy",
		);
	});

	it("is the same for every puzzle of a type", () => {
		const sent = new Map<string, Set<string>>();
		for (const puzzle of readPuzzles()) {
			if (isKids(puzzle)) continue;
			const type = puzzleType(puzzle);
			const urls = sent.get(type) ?? new Set();
			sent.set(type, urls);
			for (const count of [
				...startCounts(puzzle),
				...finishCounts(played(puzzle, "won", 3)),
				...finishCounts(played(puzzle, "lost")),
			])
				urls.add(countUrl(count));
		}
		// play, started, won, tips and lost: no number, word, category or clue makes one more.
		for (const urls of sent.values()) expect(urls.size).toBe(5);
	});
});
