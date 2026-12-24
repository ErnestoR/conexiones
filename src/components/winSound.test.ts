import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Group, Puzzle } from "~/data/schema";
import {
	clearSelection,
	createGame,
	type GameState,
	type SubmitOutcome,
	submitGuess,
	toggleWord,
} from "~/game/engine";
import { testPuzzle } from "~/game/fixtures";
import { openWinSound, playsWinSound } from "./winSound";

/** Plays guesses in order and returns what each one led to. */
function outcomes(puzzle: Puzzle, guesses: readonly (readonly string[])[]) {
	let state: GameState = createGame(puzzle);
	return guesses.map((words): SubmitOutcome => {
		const selected = words.reduce(toggleWord, clearSelection(state));
		const result = submitGuess(selected);
		state = result.state;
		return result.outcome;
	});
}

describe("playsWinSound", () => {
	const [a, b, c, d] = testPuzzle.groups.map((group) => group.words) as [
		Group["words"],
		Group["words"],
		Group["words"],
		Group["words"],
	];
	const oneAway = (own: Group["words"], other: Group["words"]) => [
		...own.slice(0, 3),
		other[0],
	];

	it("is only for the guess that solves the fourth group", () => {
		const results = outcomes(testPuzzle, [
			a,
			oneAway(b, c),
			oneAway(b, c),
			b,
			c,
			d,
		]);
		expect(results.map((o) => o.kind)).toEqual([
			"correct",
			"one-away",
			"repeat",
			"correct",
			"correct",
			"correct",
		]);
		expect(results.map((o) => playsWinSound(o, true))).toEqual([
			false,
			false,
			false,
			false,
			false,
			true,
		]);
	});

	it("stays quiet on a loss", () => {
		const results = outcomes(testPuzzle, [
			oneAway(a, b),
			oneAway(b, c),
			oneAway(c, d),
			oneAway(d, a),
		]);
		expect(results.at(-1)).toMatchObject({ status: "lost" });
		expect(results.some((o) => playsWinSound(o, true))).toBe(false);
	});

	it("stays quiet on a win with the switch off", () => {
		const results = outcomes(testPuzzle, [a, b, c, d]);
		expect(results.at(-1)).toMatchObject({ status: "won" });
		expect(results.some((o) => playsWinSound(o, false))).toBe(false);
	});
});

interface Started {
	kind: "tone" | "noise";
	at: number;
}

/** The part of Web Audio the sound uses, recording which sources start and when. */
class FakeAudioContext {
	static opened: FakeAudioContext[] = [];
	/** What `resume` does: a browser that allows audio, blocks it, or keeps it waiting. */
	static resume: () => Promise<void> = () => Promise.resolve();

	readonly started: Started[] = [];
	readonly sources: { onended: (() => void) | null }[] = [];
	readonly currentTime = 5;
	readonly sampleRate = 8000;
	readonly destination = {};
	resumed = 0;
	closed = false;

	constructor() {
		FakeAudioContext.opened.push(this);
	}
	resume() {
		this.resumed += 1;
		return FakeAudioContext.resume();
	}
	close() {
		this.closed = true;
		return Promise.resolve();
	}

	private node() {
		const param = {
			value: 0,
			setValueAtTime: vi.fn(),
			linearRampToValueAtTime: vi.fn(),
			exponentialRampToValueAtTime: vi.fn(),
			setValueCurveAtTime: vi.fn(),
			setTargetAtTime: vi.fn(),
		};
		return {
			gain: param,
			frequency: param,
			Q: param,
			connect: <T>(next: T) => next,
		};
	}
	private source(kind: Started["kind"]) {
		const source = {
			...this.node(),
			onended: null,
			start: (at: number) => this.started.push({ kind, at }),
			stop: vi.fn(),
		};
		this.sources.push(source);
		return source;
	}
	createGain() {
		return this.node();
	}
	createBiquadFilter() {
		return this.node();
	}
	createOscillator() {
		return this.source("tone");
	}
	createBufferSource() {
		return this.source("noise");
	}
	createBuffer(_channels: number, length: number) {
		return { getChannelData: () => new Float32Array(length) };
	}
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const theContext = () => {
	expect(FakeAudioContext.opened).toHaveLength(1);
	return FakeAudioContext.opened[0] as FakeAudioContext;
};

describe("openWinSound", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		FakeAudioContext.opened = [];
		FakeAudioContext.resume = () => Promise.resolve();
		vi.stubGlobal("AudioContext", FakeAudioContext);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("unlocks audio at once and makes no sound until it is played", async () => {
		openWinSound();
		expect(theContext().resumed).toBe(1);
		await settle();
		expect(theContext().started).toEqual([]);
	});

	it("plays the pop at once and the jingle right after it", async () => {
		openWinSound().play();
		await settle();
		const { started, currentTime } = theContext();
		const pop = started.filter((s) => s.kind === "noise").map((s) => s.at);
		expect(pop.length).toBeGreaterThan(0);
		for (const at of pop) expect(at - currentTime).toBeLessThan(0.02);
		const popAt = pop[0] as number;
		const jingle = started
			.filter((s) => s.kind === "tone" && s.at > popAt)
			.map((s) => s.at - popAt);
		expect(Math.min(...jingle)).toBeGreaterThan(0.1);
		expect(Math.min(...jingle)).toBeLessThan(0.3);
		expect(Math.max(...jingle)).toBeLessThan(1);
	});

	it("plays once however often it is asked, then closes", async () => {
		const sound = openWinSound();
		sound.play();
		sound.play();
		await settle();
		const once = theContext().started.length;
		sound.play();
		await settle();
		expect(theContext().started).toHaveLength(once);
		expect(theContext().closed).toBe(false);
		for (const source of theContext().sources) source.onended?.();
		await settle();
		expect(theContext().closed).toBe(true);
	});

	it("never plays once stopped, before or while audio unlocks", async () => {
		const before = openWinSound();
		before.stop();
		before.play();
		const during = openWinSound();
		during.play();
		during.stop();
		await vi.advanceTimersByTimeAsync(200);
		expect(FakeAudioContext.opened).toHaveLength(2);
		for (const context of FakeAudioContext.opened) {
			expect(context.started).toEqual([]);
			expect(context.closed).toBe(true);
		}
	});

	it("drops the sound when the browser unlocks audio long after the win", async () => {
		let unlock = () => {};
		FakeAudioContext.resume = () =>
			new Promise((resolve) => {
				unlock = resolve;
			});
		openWinSound().play();
		await vi.advanceTimersByTimeAsync(5000);
		unlock();
		await settle();
		expect(theContext().started).toEqual([]);
		expect(theContext().closed).toBe(true);
	});

	it("does nothing, quietly, where audio is missing, broken or refused", async () => {
		const playThrough = async () => {
			const sound = openWinSound();
			sound.play();
			await settle();
			sound.stop();
			await vi.advanceTimersByTimeAsync(200);
		};
		vi.stubGlobal("AudioContext", undefined);
		await playThrough();
		vi.stubGlobal(
			"AudioContext",
			class {
				constructor() {
					throw new Error("no audio device");
				}
			},
		);
		await playThrough();
		vi.stubGlobal("AudioContext", FakeAudioContext);
		FakeAudioContext.resume = () => Promise.reject(new Error("not allowed"));
		// Vitest fails the run on an unhandled rejection.
		await playThrough();
		expect(theContext().started).toEqual([]);
	});

	it("asks Safari to mix with other audio and obey the silent switch", () => {
		const audioSession = { type: "auto" };
		vi.stubGlobal("navigator", { audioSession });
		openWinSound();
		expect(audioSession.type).toBe("ambient");
	});
});
