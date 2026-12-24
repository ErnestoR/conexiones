import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	EMPTY_STATS,
	loadGame,
	loadSoundOn,
	loadStats,
	recordResult,
	saveGame,
	saveSoundOn,
	saveStats,
} from "./storage";

describe("recordResult", () => {
	it("counts games and builds a streak from consecutive daily wins", () => {
		let stats = recordResult(EMPTY_STATS, { won: true, dailyDay: 10 });
		expect(stats).toMatchObject({
			played: 1,
			won: 1,
			currentStreak: 1,
			maxStreak: 1,
			lastWonDay: 10,
		});
		stats = recordResult(stats, { won: true, dailyDay: 11 });
		expect(stats).toMatchObject({
			played: 2,
			won: 2,
			currentStreak: 2,
			maxStreak: 2,
			lastWonDay: 11,
		});
		stats = recordResult(stats, { won: true, dailyDay: 13 });
		expect(stats).toMatchObject({
			played: 3,
			won: 3,
			currentStreak: 1,
			maxStreak: 2,
			lastWonDay: 13,
		});
	});

	it("resets the streak on a daily loss and ignores archive games for streaks", () => {
		let stats = recordResult(EMPTY_STATS, { won: true, dailyDay: 5 });
		stats = recordResult(stats, { won: false, dailyDay: 6 });
		expect(stats).toMatchObject({
			played: 2,
			won: 1,
			currentStreak: 0,
			maxStreak: 1,
			lastWonDay: 5,
		});
		stats = recordResult(stats, { won: true, dailyDay: null });
		expect(stats).toMatchObject({
			played: 3,
			won: 2,
			currentStreak: 0,
			lastWonDay: 5,
		});
		stats = recordResult(stats, { won: false, dailyDay: null });
		expect(stats).toMatchObject({ played: 4, won: 2, currentStreak: 0 });
	});

	it("does not double count a win recorded twice for the same day", () => {
		const once = recordResult(EMPTY_STATS, { won: true, dailyDay: 3 });
		const twice = recordResult(once, { won: true, dailyDay: 3 });
		expect(twice.currentStreak).toBe(1);
		expect(twice.lastWonDay).toBe(3);
	});
});

const saved = new Map<string, string>();
beforeEach(() => {
	saved.clear();
	vi.stubGlobal("window", {
		localStorage: {
			getItem: (key: string) => saved.get(key) ?? null,
			setItem: (key: string, value: string) => saved.set(key, value),
		},
	});
});
afterEach(() => vi.unstubAllGlobals());

describe("a saved game", () => {
	const played = {
		v: 1,
		order: ["b", "a"],
		guesses: [["a"], ["b"]],
		recorded: true,
	} as const;
	const store = (game: object) =>
		saved.set("conexiones:puzzle:3", JSON.stringify(game));

	it("keeps the tips used", () => {
		const game = {
			...played,
			order: [...played.order],
			guesses: [["a"], ["b"]],
			tips: ["yellow" as const, "yellow" as const, "blue" as const],
		};
		saveGame(3, game);
		expect(loadGame(3)).toEqual(game);
	});

	it("from before tips existed loads whole, with none used", () => {
		store(played);
		expect(loadGame(3)).toEqual({ ...played, tips: [] });
	});

	it("never loses its progress to broken tips", () => {
		for (const tips of [
			null,
			2,
			"yellow",
			["pink"],
			["yellow", "yellow", "green", "blue"],
		]) {
			store({ ...played, tips });
			expect(loadGame(3)).toEqual({ ...played, tips: [] });
		}
	});
});

describe("the sound switch", () => {
	it("is on by default and remembers what the player chose", () => {
		expect(loadSoundOn()).toBe(true);
		saveSoundOn(false);
		expect(loadSoundOn()).toBe(false);
		saveSoundOn(true);
		expect(loadSoundOn()).toBe(true);
	});

	it("falls back to on when the saved value is broken", () => {
		for (const raw of ["", "nope", "0", '"false"', "{}"]) {
			saved.set("conexiones:sound", raw);
			expect(loadSoundOn()).toBe(true);
		}
	});

	it("leaves progress and stats alone", () => {
		const game = {
			v: 1,
			order: ["a"],
			guesses: [["a"]],
			tips: ["green" as const],
			recorded: true,
		};
		const stats = { ...EMPTY_STATS, played: 7, won: 5, maxStreak: 3 };
		saveGame(3, { ...game, v: 1 });
		saveStats(stats);
		saveSoundOn(false);
		saveSoundOn(true);
		expect(loadGame(3)).toEqual(game);
		expect(loadStats()).toEqual(stats);
	});

	it("is on, and does not throw, without localStorage", () => {
		vi.stubGlobal("window", {
			get localStorage() {
				throw new Error("blocked");
			},
		});
		saveSoundOn(false);
		expect(loadSoundOn()).toBe(true);
	});
});
