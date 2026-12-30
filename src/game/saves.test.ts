import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createGame,
	isPlayedOn,
	mistakesMade,
	restoreGame,
	solvedGroups,
	status,
} from "./engine";
import { fakeStorage } from "./fakeStorage";
import { testPuzzle } from "./fixtures";
import { LIVE_GAMES, LIVE_REST } from "./liveSaves";
import { progressOf } from "./progress";
import {
	EMPTY_STATS,
	eraseProgress,
	isFromNewer,
	loadAppearance,
	loadGame,
	loadResets,
	loadSoundOn,
	loadStats,
	loadTutorialSeen,
	openProgress,
	recordResult,
	type Stats,
	saveAppearance,
	saveSoundOn,
	saveTutorialSeen,
} from "./storage";

const { id } = testPuzzle;
const GAME = `conexiones:puzzle:${id}`;
const STATS = "conexiones:stats";
const ASIDE = "conexiones:puzzle:aside:";

let device: Storage;
/** How much fits, in letters. */
let room: number;
beforeEach(() => {
	room = Number.POSITIVE_INFINITY;
	device = fakeStorage();
	const { setItem } = device;
	vi.spyOn(Object.getPrototypeOf(device), "setItem").mockImplementation(
		function (this: Storage, key, value) {
			const used = Object.entries(this).filter(([other]) => other !== key);
			if (used.join("").length + `${key}${value}`.length > room)
				throw new Error("QuotaExceededError");
			setItem.call(this, key as string, value as string);
		},
	);
	vi.stubGlobal("window", { localStorage: device });
});
afterEach(() => vi.unstubAllGlobals());

const kept = () => ({ ...device }) as Record<string, string>;
const asides = () =>
	Object.fromEntries(
		Object.entries(kept())
			.filter(([key]) => key.startsWith(ASIDE))
			.map(([key, raw]) => [key.slice(ASIDE.length), raw]),
	);

/** What the page does when it opens the puzzle: it reads the save, and saves the game at once. */
function open() {
	const saved = loadGame(id);
	const state = saved ? restoreGame(testPuzzle, saved) : createGame(testPuzzle);
	const { order, guesses, tips } = state;
	openProgress().saveGame(id, {
		v: 1,
		order: [...order],
		guesses: guesses.map((guess) => [...guess]),
		tips: [...tips],
		recorded: saved?.recorded ?? false,
	});
	return state;
}

/** A save with some of it changed. */
const half = JSON.parse(LIVE_GAMES.half);
const seed = (key: string, change: object, from: object = half) => {
	const raw = JSON.stringify({ ...from, ...change });
	device.setItem(key, raw);
	return raw;
};

describe("what the live version saved", () => {
	beforeEach(() => {
		for (const [key, raw] of Object.entries(LIVE_REST))
			device.setItem(key, raw);
	});

	it.each([
		["half", "playing", 2, 1, 2],
		["won", "won", 4, 0, 0],
		["lost", "lost", 0, 4, 0],
		["opened", "none", 0, 0, 0],
	] as const)(
		"goes on as it was, and opening it changes no letter: %s",
		(name, progress, solved, mistakes, tips) => {
			const raw = LIVE_GAMES[name];
			device.setItem(GAME, raw);
			const { resets, ...game } = JSON.parse(raw);
			expect(loadGame(id)).toEqual(game);
			expect(isPlayedOn(testPuzzle.words, game)).toBe(true);
			expect(progressOf(testPuzzle)).toBe(progress);
			const state = open();
			expect(state.order).toEqual(game.order);
			expect(solvedGroups(state)).toHaveLength(solved);
			expect(mistakesMade(state)).toBe(mistakes);
			expect(state.tips).toHaveLength(tips);
			expect(kept()).toEqual({ ...LIVE_REST, [GAME]: raw });
		},
	);

	it("is not loaded from before a reset, and leaves nothing behind", () => {
		device.setItem(GAME, LIVE_GAMES.beforeReset);
		expect(loadGame(id)).toBeNull();
		expect(open().guesses).toEqual([]);
		expect(kept()).toEqual({ ...LIVE_REST, [GAME]: LIVE_GAMES.opened });
		// On a device that was never reset, the same save is a game.
		device.removeItem("conexiones:resets");
		device.setItem(GAME, LIVE_GAMES.beforeReset);
		expect(open().guesses).toHaveLength(1);
		expect(device.getItem(GAME)).toBe(LIVE_GAMES.beforeReset);
	});

	it("has its stats, settings and tutorials", () => {
		const stats = JSON.parse(LIVE_REST[STATS]);
		expect(loadStats()).toEqual(stats);
		openProgress().saveStats(stats);
		expect(loadResets()).toBe(1);
		expect(loadSoundOn()).toBe(false);
		expect(loadAppearance()).toBe("dark");
		expect(loadTutorialSeen("ordinary")).toBe(true);
		expect(loadTutorialSeen("kids")).toBe(true);
		expect(kept()).toEqual(LIVE_REST);
	});
});

describe("a game from a newer version", () => {
	it("stays as it is, whatever is played here, and does not count as played", () => {
		for (const newer of [
			{ v: 2 },
			{ v: 3, guesses: undefined, moves: "2.1.4" },
		]) {
			const raw = seed(GAME, newer);
			expect(isFromNewer(id)).toBe(true);
			expect(open()).toEqual(createGame(testPuzzle));
			expect(kept()).toEqual({ [GAME]: raw });
		}
	});

	it("goes with the others when the player erases their progress", () => {
		seed(GAME, { v: 2 });
		seed(STATS, { v: 2 }, EMPTY_STATS);
		eraseProgress(1);
		expect(kept()).toEqual({ "conexiones:resets": "1" });
		expect(isFromNewer(id)).toBe(false);
	});

	it("that still has a `v` this one knows keeps what it added", () => {
		const added = { seconds: 74, marks: ["a"] };
		seed(GAME, added);
		openProgress().saveGame(id, { ...half, guesses: [] });
		expect(JSON.parse(device.getItem(GAME) as string)).toEqual({
			...half,
			...added,
			guesses: [],
			resets: 0,
		});
		seed(STATS, { byType: { easy: 3 } }, { ...EMPTY_STATS, played: 3 });
		openProgress().saveStats(
			recordResult(loadStats() ?? EMPTY_STATS, { won: true, daily: null }),
		);
		expect(JSON.parse(device.getItem(STATS) as string)).toEqual({
			...EMPTY_STATS,
			played: 4,
			won: 1,
			byType: { easy: 3 },
		});
		expect(asides()).toEqual({});
	});
});

describe("a damaged game", () => {
	it.each([
		"{",
		"half a sa",
		"null",
		"7",
		"[]",
		'"x"',
		"{}",
		JSON.stringify({ ...half, guesses: null }),
	])("is set aside, and the puzzle starts again: %j", (raw) => {
		device.setItem(GAME, raw);
		expect(loadGame(id)).toBeNull();
		expect(asides()).toEqual({});
		open();
		expect(asides()).toEqual({ [`puzzle:${id}:1`]: raw });
		expect(JSON.parse(device.getItem(GAME) as string)).toEqual({
			...JSON.parse(LIVE_GAMES.opened),
			resets: 0,
		});
		// From then on it is a save like any other.
		open();
		expect(Object.keys(kept())).toHaveLength(2);
	});

	it("never takes the place of one that was set aside before", () => {
		for (const raw of ["{", "[", "{"]) {
			device.setItem(GAME, raw);
			open();
		}
		expect(asides()).toEqual({
			[`puzzle:${id}:1`]: "{",
			[`puzzle:${id}:2`]: "[",
		});
	});

	it("stays where it is when there is no room to set it aside", () => {
		const raw = JSON.stringify({ ...half, guesses: "none" });
		device.setItem(GAME, raw);
		room = `${GAME}${raw}`.length + 40;
		expect(open()).toEqual(createGame(testPuzzle));
		expect(kept()).toEqual({ [GAME]: raw });
		// And is set aside as soon as there is.
		room = Number.POSITIVE_INFINITY;
		open();
		expect(asides()).toEqual({ [`puzzle:${id}:1`]: raw });
	});

	it("is not looked at again by a tab from before a reset", () => {
		const before = openProgress();
		device.setItem(GAME, "{");
		eraseProgress(1);
		before.saveGame(id, { ...half });
		before.saveStats({ ...EMPTY_STATS, played: 9 });
		expect(kept()).toEqual({ "conexiones:resets": "1" });
	});
});

describe("a game that is only partly odd", () => {
	const [wrong, first, second] = half.guesses;

	it.each([
		["no order", { order: null }, half.guesses, half.tips],
		["an order with a number in it", { order: [4] }, half.guesses, half.tips],
		[
			"a word twice in its order",
			{ order: [...half.order.slice(1), half.order[1]] },
			half.guesses,
			half.tips,
		],
		[
			"an odd last guess",
			{ guesses: [wrong, first, 5] },
			[wrong, first],
			half.tips,
		],
		[
			"a guess with a word of no puzzle",
			{ guesses: [wrong, ["Ámbar", "Trilobite", "Amonite", "???"], second] },
			[wrong],
			half.tips,
		],
		["an odd tip", { tips: ["yellow", "pink"] }, half.guesses, ["yellow"]],
		["tips that are none", { tips: 2 }, half.guesses, []],
		[
			"an odd mark that it was counted",
			{ recorded: "yes" },
			half.guesses,
			half.tips,
		],
		["an odd number of resets", { resets: "1" }, half.guesses, half.tips],
		["a `v` that says nothing", { v: "one" }, half.guesses, half.tips],
	])(
		"goes on with what is good, and is set aside whole: %s",
		(_, change, guesses, tips) => {
			device.setItem("conexiones:resets", "1");
			const raw = seed(GAME, change);
			const state = open();
			expect(state.guesses).toEqual(guesses);
			expect(state.tips).toEqual(tips);
			expect([...state.order].sort()).toEqual([...testPuzzle.words].sort());
			expect(status(state)).toBe("playing");
			expect(asides()).toEqual({ [`puzzle:${id}:1`]: raw });
			// What is saved now is whole, and opening it again changes nothing.
			const now = device.getItem(GAME);
			expect(open()).toEqual(state);
			expect(device.getItem(GAME)).toBe(now);
			expect(Object.keys(asides())).toHaveLength(1);
		},
	);

	it("is never counted twice", () => {
		seed(GAME, { recorded: 1 });
		expect(loadGame(id)?.recorded).toBe(true);
		seed(GAME, { tips: 5 }, JSON.parse(LIVE_GAMES.won));
		expect(loadGame(id)?.recorded).toBe(true);
	});

	it("from before a reset is gone, odd or not", () => {
		device.setItem("conexiones:resets", "2");
		seed(GAME, { tips: 5 });
		expect(loadGame(id)).toBeNull();
		open();
		expect(asides()).toEqual({});
	});

	it("with the words of another puzzle starts again, and is set aside", () => {
		const order = half.order.map((w: string) => (w === "Acta" ? "Zinc" : w));
		const raw = seed(GAME, { order });
		expect(open()).toEqual(createGame(testPuzzle));
		expect(asides()).toEqual({ [`puzzle:${id}:1`]: raw });
	});
});

describe("stats", () => {
	const forty = {
		v: 1,
		played: 40,
		won: 31,
		currentStreak: 5,
		maxStreak: 9,
		lastWonDay: 6,
	} as const;
	const win = () => {
		const stats = loadStats();
		const next =
			stats &&
			recordResult(stats, {
				won: true,
				daily: { day: 7, before: 6, over: true },
			});
		if (next) openProgress().saveStats(next);
		return next;
	};

	it("from a newer version stay as they are", () => {
		const raw = seed(STATS, { v: 2, days: [] }, forty);
		expect(loadStats()).toBeNull();
		openProgress().saveStats({ ...EMPTY_STATS, played: 1 });
		expect(kept()).toEqual({ [STATS]: raw });
	});

	it("that are damaged start again, and are set aside", () => {
		for (const raw of ["{", "null", "[]"]) {
			device.setItem(STATS, raw);
			expect(win()?.played).toBe(1);
			expect(Object.values(asides())).toContain(raw);
		}
	});

	it.each([
		[{ played: "40" }, { played: 31 }],
		[{ won: null }, { won: 0 }],
		[{ won: -1 }, { won: 0 }],
		[{ currentStreak: 1.5 }, { currentStreak: 0 }],
		[{ maxStreak: undefined }, { maxStreak: 5 }],
		[{ maxStreak: 2 ** 53 }, { maxStreak: 5 }],
		[{ lastWonDay: "6" }, { lastWonDay: null }],
		[{ v: 0 }, {}],
	] as [object, Partial<Stats>][])(
		"lose only the number that is odd: %j",
		(change, read) => {
			const raw = seed(STATS, change, forty);
			expect(loadStats()).toEqual({ ...forty, ...read });
			// Reading saves nothing.
			expect(kept()).toEqual({ [STATS]: raw });
			win();
			expect(asides()).toEqual({ "stats:1": raw });
			expect(loadStats()?.played).toBe((read.played ?? 40) + 1);
		},
	);

	it("are not saved when the odd ones find no room aside", () => {
		const raw = seed(STATS, { won: null }, forty);
		room = `${STATS}${raw}`.length + 20;
		win();
		expect(kept()).toEqual({ [STATS]: raw });
	});
});

describe("a setting that cannot be read", () => {
	it("counts as not chosen, and is set aside when the player chooses", () => {
		device.setItem("conexiones:sound", '"loud"');
		device.setItem("conexiones:appearance", '"sepia"');
		device.setItem("conexiones:tutorial", "1");
		expect(loadSoundOn()).toBe(true);
		expect(loadAppearance()).toBe("system");
		expect(loadTutorialSeen("ordinary")).toBe(false);
		expect(asides()).toEqual({});
		saveSoundOn(false);
		saveAppearance("dark");
		saveTutorialSeen("ordinary");
		expect(loadSoundOn()).toBe(false);
		expect(loadAppearance()).toBe("dark");
		expect(loadTutorialSeen("ordinary")).toBe(true);
		expect(asides()).toEqual({
			"sound:1": '"loud"',
			"appearance:1": '"sepia"',
			"tutorial:1": "1",
		});
	});

	it("from a newer version stays as it is", () => {
		const raw = JSON.stringify({ v: 2, win: false });
		for (const key of ["sound", "appearance", "tutorial:kids"])
			device.setItem(`conexiones:${key}`, raw);
		saveSoundOn(false);
		saveAppearance("dark");
		saveTutorialSeen("kids");
		expect(new Set(Object.values(kept()))).toEqual(new Set([raw]));
	});
});

describe("erasing the progress", () => {
	it("deletes what was set aside too, and settles an odd count", () => {
		device.setItem(GAME, "{");
		device.setItem(STATS, "[");
		device.setItem("conexiones:resets", '{"v":2}');
		device.setItem("conexiones:sound", "false");
		open();
		openProgress().saveStats(EMPTY_STATS);
		expect(Object.keys(asides())).toHaveLength(2);
		expect(loadResets()).toBe(0);
		eraseProgress(loadResets() + 1);
		expect(kept()).toEqual({
			"conexiones:resets": "1",
			"conexiones:sound": "false",
		});
	});

	it("does so in a tab on the live version, which knows of nothing aside", () => {
		device.setItem(GAME, "{");
		device.setItem(STATS, "[");
		open();
		openProgress().saveStats(EMPTY_STATS);
		// As that version has it.
		for (const key of Object.keys(device))
			if (key === STATS || key.startsWith("conexiones:puzzle:"))
				device.removeItem(key);
		expect(kept()).toEqual({});
	});
});

it("plays on without any storage", () => {
	vi.stubGlobal("window", {
		get localStorage() {
			throw new Error("blocked");
		},
	});
	expect(open()).toEqual(createGame(testPuzzle));
	openProgress().saveStats({ ...EMPTY_STATS, played: 1 });
	expect(loadStats()).toEqual(EMPTY_STATS);
	expect(isFromNewer(id)).toBe(false);
	saveAppearance("dark");
	expect(loadAppearance()).toBe("system");
});
