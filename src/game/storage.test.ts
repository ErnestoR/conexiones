import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dayOf } from "./daily";
import { fakeStorage } from "./fakeStorage";
import {
	EMPTY_STATS,
	eraseProgress,
	loadAppearance,
	loadGame,
	loadResets,
	loadSoundOn,
	loadStats,
	loadTutorialSeen,
	openProgress,
	recordResult,
	type SavedGame,
	saveAppearance,
	saveSoundOn,
	saveTutorialSeen,
} from "./storage";

/** A game of a day whose day before has puzzles too; `over` when it was the day's last. */
const on = (day: number, over = true, before: number | null = day - 1) => ({
	day,
	before,
	over,
});

describe("recordResult", () => {
	it("counts games and builds a streak from consecutive daily wins", () => {
		let stats = recordResult(EMPTY_STATS, { won: true, daily: on(10) });
		expect(stats).toMatchObject({
			played: 1,
			won: 1,
			currentStreak: 1,
			maxStreak: 1,
			lastWonDay: 10,
		});
		stats = recordResult(stats, { won: true, daily: on(11) });
		expect(stats).toMatchObject({
			played: 2,
			won: 2,
			currentStreak: 2,
			maxStreak: 2,
			lastWonDay: 11,
		});
		stats = recordResult(stats, { won: true, daily: on(13) });
		expect(stats).toMatchObject({
			played: 3,
			won: 3,
			currentStreak: 1,
			maxStreak: 2,
			lastWonDay: 13,
		});
	});

	it("resets the streak on the loss of a day's only puzzle and ignores other days' games", () => {
		let stats = recordResult(EMPTY_STATS, { won: true, daily: on(5) });
		stats = recordResult(stats, { won: false, daily: on(6) });
		expect(stats).toMatchObject({
			played: 2,
			won: 1,
			currentStreak: 0,
			maxStreak: 1,
			lastWonDay: 5,
		});
		stats = recordResult(stats, { won: true, daily: null });
		expect(stats).toMatchObject({
			played: 3,
			won: 2,
			currentStreak: 0,
			lastWonDay: 5,
		});
		stats = recordResult(stats, { won: false, daily: null });
		expect(stats).toMatchObject({ played: 4, won: 2, currentStreak: 0 });
	});

	it("adds a day once, however many of its puzzles are won", () => {
		let stats = recordResult(EMPTY_STATS, { won: true, daily: on(3, false) });
		stats = recordResult(stats, { won: true, daily: on(3, false) });
		stats = recordResult(stats, { won: true, daily: on(3) });
		expect(stats).toMatchObject({
			played: 3,
			won: 3,
			currentStreak: 1,
			lastWonDay: 3,
		});
	});

	it("keeps the streak through a loss while the day can still be won, or was", () => {
		const before = { ...EMPTY_STATS, currentStreak: 4, maxStreak: 4 };
		const lostFirst = recordResult(
			{ ...before, lastWonDay: 6 },
			{ won: false, daily: on(7, false) },
		);
		expect(lostFirst.currentStreak).toBe(4);
		const thenWon = recordResult(lostFirst, { won: true, daily: on(7, false) });
		expect(thenWon.currentStreak).toBe(5);
		const lostLast = recordResult(thenWon, { won: false, daily: on(7) });
		expect(lostLast.currentStreak).toBe(5);
		// Every puzzle of the day lost.
		expect(
			recordResult(lostFirst, { won: false, daily: on(7) }).currentStreak,
		).toBe(0);
	});

	it("does not break the streak over days that have no puzzles", () => {
		const won = recordResult(EMPTY_STATS, { won: true, daily: on(3) });
		expect(
			recordResult(won, { won: true, daily: on(9, true, 3) }).currentStreak,
		).toBe(2);
		expect(
			recordResult(won, { won: true, daily: on(9, true, 5) }).currentStreak,
		).toBe(1);
	});

	it("goes on with the streak of the old daily puzzle, which had a day of its own", () => {
		// Won on December 23 and 24 (days 0 and 1) before puzzles had dates.
		const old = { ...EMPTY_STATS, currentStreak: 2, maxStreak: 2 };
		const today = on(1, false, dayOf("2026-12-09"));
		const yesterday = recordResult(
			{ ...old, lastWonDay: 0 },
			{ won: true, daily: today },
		);
		expect(yesterday).toMatchObject({ currentStreak: 3, lastWonDay: 1 });
		expect(
			recordResult({ ...old, lastWonDay: 1 }, { won: true, daily: today }),
		).toMatchObject({ currentStreak: 2, lastWonDay: 1 });
		// While the last day with puzzles is an earlier one, nothing goes back.
		const late = on(dayOf("2026-12-09"));
		for (const won of [true, false])
			expect(
				recordResult({ ...old, lastWonDay: 0 }, { won, daily: late }),
			).toMatchObject({ currentStreak: 2, lastWonDay: 0 });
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
		openProgress().saveGame(3, game);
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

describe("a save that is broken", () => {
	it("is no game, whichever part it is", () => {
		const game = { v: 1, order: ["a"], guesses: [["a"]] };
		saved.set("conexiones:puzzle:3", JSON.stringify(game));
		expect(loadGame(3)).toEqual({ ...game, tips: [], recorded: false });
		for (const broken of [
			{ v: 2 },
			{ order: [1] },
			{ order: null },
			{ guesses: ["a"] },
			{ guesses: undefined },
			{ recorded: 1 },
		]) {
			const raw = JSON.stringify({ ...game, ...broken });
			saved.set("conexiones:puzzle:3", raw);
			expect(loadGame(3), raw).toBeNull();
		}
	});

	it("counts nothing in the stats, whichever number it is", () => {
		const stats = { ...EMPTY_STATS, played: 7, won: 5, lastWonDay: -3 };
		openProgress().saveStats(stats);
		expect(loadStats()).toEqual(stats);
		for (const broken of [
			...["played", "won", "currentStreak", "maxStreak"].flatMap((key) =>
				[-1, 1.5, 2 ** 53, null, "1"].map((value) => ({ [key]: value })),
			),
			{ lastWonDay: 0.5 },
			{ lastWonDay: undefined },
			{ v: 0 },
		]) {
			const raw = JSON.stringify({ ...stats, ...broken });
			saved.set("conexiones:stats", raw);
			expect(loadStats(), raw).toEqual(EMPTY_STATS);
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
		openProgress().saveGame(3, { ...game, v: 1 });
		openProgress().saveStats(stats);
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

describe("light, dark or as the device", () => {
	it("is as the device until the player chooses, also when the saved value is broken", () => {
		expect(loadAppearance()).toBe("system");
		saveAppearance("dark");
		expect(loadAppearance()).toBe("dark");
		for (const raw of ["", "dark", '"sepia"', "true"]) {
			saved.set("conexiones:appearance", raw);
			expect(loadAppearance(), raw).toBe("system");
		}
	});
});

describe("erasing the progress", () => {
	const game: SavedGame = {
		v: 1,
		order: ["a"],
		guesses: [["a"]],
		tips: ["green"],
		recorded: true,
	};
	const stats = { ...EMPTY_STATS, played: 7, won: 5, maxStreak: 3 };
	let isFull: boolean;
	let device: Storage;
	beforeEach(() => {
		isFull = false;
		device = fakeStorage(() => isFull);
		vi.stubGlobal("window", { localStorage: device });
	});

	it("deletes every game and the stats, and nothing else", () => {
		const before = openProgress();
		for (const id of [3, 40, 284]) before.saveGame(id, game);
		before.saveStats(stats);
		saveSoundOn(false);
		saveAppearance("dark");
		saveTutorialSeen("ordinary");
		device.setItem("another-app:stats", "7");
		eraseProgress(1);
		expect(loadGame(3)).toBeNull();
		expect(loadStats()).toEqual(EMPTY_STATS);
		expect(loadSoundOn()).toBe(false);
		expect(loadAppearance()).toBe("dark");
		expect(loadTutorialSeen("ordinary")).toBe(true);
		expect(loadTutorialSeen("kids")).toBe(false);
		expect(Object.keys(device).sort()).toEqual([
			"another-app:stats",
			"conexiones:appearance",
			"conexiones:resets",
			"conexiones:sound",
			"conexiones:tutorial",
		]);
	});

	it("leaves a game that was open before it unable to save, and no other", () => {
		const before = openProgress();
		before.saveGame(3, game);
		eraseProgress(1);
		before.saveGame(3, game);
		before.saveStats(stats);
		expect(loadGame(3)).toBeNull();
		expect(loadStats()).toEqual(EMPTY_STATS);

		const after = openProgress();
		after.saveGame(3, { ...game, guesses: [] });
		before.saveGame(3, game);
		expect(loadGame(3)?.guesses).toEqual([]);
	});

	it("does not bring back a game that another tab saved in the same moment, or with an earlier release", () => {
		openProgress().saveGame(3, game);
		const late = device.getItem("conexiones:puzzle:3") as string;
		expect(loadGame(3)).toEqual(game);
		eraseProgress(1);
		for (const raw of [late, JSON.stringify(game)]) {
			device.setItem("conexiones:puzzle:3", raw);
			expect(loadGame(3)).toBeNull();
		}
		openProgress().saveGame(3, game);
		expect(loadGame(3)).toEqual(game);
	});

	it.each([null, "", "null", "NaN", "-1", "1.5", '"2"', "{", "[2]", "true"])(
		"costs no game when its count is lost or damaged: %j",
		(count) => {
			eraseProgress(1);
			eraseProgress(2);
			openProgress().saveGame(3, game);
			if (count === null) device.removeItem("conexiones:resets");
			else device.setItem("conexiones:resets", count);
			expect(loadGame(3)).toEqual(game);
			// Opening the puzzle saves it again.
			openProgress().saveGame(3, game);
			expect(loadGame(3)).toEqual(game);
			eraseProgress(loadResets() + 1);
			expect(loadGame(3)).toBeNull();
		},
	);

	it("works on a device with no room left, where the games made way for it", () => {
		const before = openProgress();
		before.saveGame(3, game);
		isFull = true;
		vi.spyOn(Object.getPrototypeOf(device), "removeItem").mockImplementation(
			function (this: Storage, key: unknown) {
				delete this[key as string];
				isFull = false;
			},
		);
		eraseProgress(1);
		expect(loadResets()).toBe(1);
		before.saveGame(3, game);
		expect(loadGame(3)).toBeNull();
	});
});
