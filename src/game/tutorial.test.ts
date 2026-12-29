import { describe, expect, it } from "vitest";
import { DEMOS } from "~/data/demos";
import { DIFFICULTIES } from "~/data/schema";
import { mistakesMade, status } from "./engine";
import { shownTips } from "./tips";
import {
	advance,
	goBy,
	isRunning,
	type Playhead,
	playDemo,
	SCENES,
	type SceneName,
	startAt,
	togglePause,
} from "./tutorial";

const TIMES = {
	lead: 1,
	tap: 2,
	press: 3,
	bounce: 4,
	move: 5,
	merge: 6,
	shake: 7,
	notice: 8,
};

const demo = DEMOS.ordinary.text;
const [yellow, , blue] = demo.puzzle.groups;
const played = playDemo(demo, TIMES);
const framesOf = (name: SceneName) =>
	played.find((scene) => scene.name === name)?.frames ?? [];
const endOf = (name: SceneName) => {
	const end = framesOf(name).at(-1);
	if (!end) throw new Error(`no frames in ${name}`);
	return end;
};

describe("playDemo", () => {
	it("solves the four groups, from the easiest, with one mistake", () => {
		expect(played.map(({ name }) => name)).toEqual(SCENES);
		expect(endOf("green").solved.map((g) => g.difficulty)).toEqual([
			"yellow",
			"green",
		]);
		const { game, solved, words } = endOf("end");
		expect(solved.map((g) => g.difficulty)).toEqual(DIFFICULTIES);
		expect(words).toEqual([]);
		expect(status(game)).toBe("won");
		expect(mistakesMade(game)).toBe(1);
	});

	it("goes through what a game shows: taps, a pressed button, the bounce, the move and the bar", () => {
		const frames = framesOf("yellow");
		expect(frames.map(({ selected }) => selected.length)).toEqual([
			0, 1, 2, 3, 4, 4, 4, 4, 0, 0,
		]);
		expect(frames.map(({ ms }) => ms)).toEqual([1, 2, 2, 2, 2, 3, 4, 5, 6, 0]);
		expect(frames[5]?.pressed).toBe("submit");
		expect(frames[6]?.bouncing).toEqual(yellow.words);
		expect([...(frames[7]?.words.slice(0, 4) ?? [])].sort()).toEqual(
			[...yellow.words].sort(),
		);
		expect(frames[7]?.solved).toEqual([]);
		expect(frames[8]?.merging?.group).toBe(yellow);
		expect(frames[9]?.solved).toEqual([yellow]);
	});

	it("shuffles once, which only changes the order", () => {
		const before = endOf("green");
		const after = endOf("shuffle");
		expect(after.words).not.toEqual(before.words);
		expect([...after.words].sort()).toEqual([...before.words].sort());
		expect(mistakesMade(after.game)).toBe(0);
		expect(framesOf("shuffle").map(({ pressed }) => pressed)).toEqual([
			null,
			"shuffle",
			null,
		]);
	});

	it("says ¡Casi! until the scene is over, and spends a mistake", () => {
		expect(framesOf("doubt").some(({ oneAway }) => oneAway)).toBe(false);
		expect(endOf("oneAway").oneAway).toBe(true);
		expect(mistakesMade(endOf("oneAway").game)).toBe(1);
		expect(framesOf("clue").some(({ oneAway }) => oneAway)).toBe(false);
	});

	it("then takes out the one that is of another group, before the tips", () => {
		const said = framesOf("oneAway").filter(({ oneAway }) => oneAway);
		expect(said.map(({ selected }) => selected.length)).toEqual([4, 4, 3]);
		expect(said.map(({ ms }) => ms).slice(0, 2)).toEqual([7, 8]);
		for (const word of endOf("oneAway").selected)
			expect(blue.words).toContain(word);
		expect(framesOf("clue")[0]?.selected).toHaveLength(3);
	});

	it("uses the three tips on the group it got wrong, at no cost", () => {
		const tips = (["clue", "pair", "category"] as const).map((name) => {
			const { game } = endOf(name);
			expect(mistakesMade(game)).toBe(1);
			return shownTips(game).at(-1);
		});
		expect(tips).toEqual([
			{ kind: "clue", clue: blue.clue },
			{ kind: "pair", words: expect.any(Array) },
			{ kind: "category", category: blue.category },
		]);
		expect(endOf("blue").solved).toContain(blue);
	});
});

describe("the playhead", () => {
	/** Three scenes: of three moments, of one and of two. */
	const beats = [3, 1, 2];
	const at = (head: Partial<Playhead>): Playhead => ({
		...startAt(true),
		...head,
	});

	it("goes through every moment by itself and stops at the end", () => {
		const seen: string[] = [];
		let head = startAt(true);
		while (isRunning(head, beats)) {
			seen.push(`${head.scene}.${head.beat}`);
			head = advance(head, beats);
		}
		expect(seen).toEqual(["0.0", "0.1", "0.2", "1.0", "2.0"]);
		expect(head).toMatchObject({ scene: 2, beat: 1 });
		expect(advance(head, beats)).toBe(head);
	});

	it("stops where it is when paused, and goes on from there", () => {
		const paused = togglePause(at({ beat: 1 }));
		expect(isRunning(paused, beats)).toBe(false);
		expect(advance(paused, beats)).toBe(paused);
		const again = togglePause(paused);
		expect(again).toEqual(at({ beat: 1 }));
		expect(isRunning(again, beats)).toBe(true);
	});

	it("plays one scene and waits when it is moved by hand", () => {
		let head = startAt(false);
		while (isRunning(head, beats)) head = advance(head, beats);
		expect(head).toMatchObject({ scene: 0, beat: 2 });
		head = goBy(head, 1, beats);
		expect(head).toMatchObject({ scene: 1, beat: 0, auto: false });
	});

	it("starts a scene over when going to it, also after a pause, and stays within the tutorial", () => {
		const paused = togglePause(at({ beat: 1 }));
		const next = goBy(paused, 1, beats);
		expect(next).toMatchObject({ scene: 1, beat: 0, held: false, auto: false });
		expect(goBy(at({ beat: 2 }), -1, beats)).toEqual(at({}));
		expect(goBy(at({ scene: 2 }), 1, beats).scene).toBe(2);
	});
});
