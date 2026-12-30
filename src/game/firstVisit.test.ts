import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { takeFirstVisit } from "./firstVisit";
import { openProgress } from "./storage";

const puzzles = [{ id: 1 }, { id: 2 }];
const kids = [{ id: 3 }];
const save = (id: number, played: { guesses?: string[][]; tips?: "blue"[] }) =>
	openProgress().saveGame(id, {
		v: 1,
		order: [],
		guesses: [],
		tips: [],
		recorded: false,
		...played,
	});

/** Gives the browser an empty storage; `full` when it keeps nothing. */
function storage({ full = false } = {}) {
	const kept = new Map<string, string>();
	const localStorage = {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => {
			if (full) throw new Error("QuotaExceededError");
			kept.set(key, value);
		},
	};
	vi.stubGlobal("window", { localStorage });
}

describe("takeFirstVisit", () => {
	beforeEach(() => storage());
	afterEach(() => void vi.unstubAllGlobals());

	it("is true once", () => {
		expect(takeFirstVisit("ordinary", puzzles)).toBe(true);
		expect(takeFirstVisit("ordinary", puzzles)).toBe(false);
	});

	it("is false for whoever has played, and stays false", () => {
		save(2, { guesses: [["a", "b", "c", "d"]] });
		expect(takeFirstVisit("ordinary", puzzles)).toBe(false);
		storage();
		save(1, { tips: ["blue"] });
		expect(takeFirstVisit("ordinary", puzzles)).toBe(false);
	});

	it("is true for whoever only opened a puzzle, which saves it too", () => {
		save(1, {});
		expect(takeFirstVisit("ordinary", puzzles)).toBe(true);
	});

	it("keeps the two sections apart", () => {
		save(1, { guesses: [["a", "b", "c", "d"]] });
		expect(takeFirstVisit("ordinary", puzzles)).toBe(false);
		expect(takeFirstVisit("kids", kids)).toBe(true);
		expect(takeFirstVisit("kids", kids)).toBe(false);
	});

	it("is false where it could not be remembered: it would open on every visit", () => {
		storage({ full: true });
		expect(takeFirstVisit("ordinary", puzzles)).toBe(false);
	});
});
