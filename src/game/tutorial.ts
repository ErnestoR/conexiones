import type { Demo } from "~/data/demos";
import { DIFFICULTIES, type Group, pictogramLabels } from "~/data/schema";
import {
	board,
	createGame,
	type GameState,
	GROUP_SIZE,
	raiseToTopRow,
	seededRng,
	shuffleBoard,
	solvedGroups,
	submitGuess,
	toggleWord,
} from "./engine";
import { askTip } from "./tips";

/** The three buttons that the demo presses. */
export type DemoButton = "tip" | "shuffle" | "submit";

/** What the demo's board shows at one moment. */
export interface Frame {
	game: GameState;
	/** Bars above the tiles. */
	solved: readonly Group[];
	/** The bar growing in over its four tiles. */
	merging: { group: Group; words: readonly string[] } | null;
	words: readonly string[];
	selected: readonly string[];
	bouncing: readonly string[];
	shaking: readonly string[];
	pressed: DemoButton | null;
	/** `¡Casi!` is on the screen. */
	oneAway: boolean;
	/** How long it stays before the next one. */
	ms: number;
}

/** How long each thing takes: the game's own times, given by the components, and how long a tap looks like one. */
export interface DemoTimes {
	/** Before the first tap of a scene. */
	lead: number;
	tap: number;
	press: number;
	bounce: number;
	move: number;
	merge: number;
	shake: number;
	/** `¡Casi!`, before the demo takes out the entry that is of another group. */
	notice: number;
}

type Act =
	| { do: "select"; words: readonly string[] }
	| { do: "takeOut"; word: string }
	| { do: "submit" }
	| { do: "shuffle" }
	| { do: "tip" };

/** A new order that nobody has to like: the same for everybody. */
const SHUFFLE_SEED = 7;

function resting(game: GameState, ms = 0): Frame {
	return {
		game,
		solved: solvedGroups(game),
		merging: null,
		words: board(game),
		selected: game.selected,
		bouncing: [],
		shaking: [],
		pressed: null,
		oneAway: false,
		ms,
	};
}

/** The moments that an act goes through, as a real game shows them; the last one is where it ends. */
function play(game: GameState, act: Act, times: DemoTimes): Frame[] {
	const pressed = (button: DemoButton) => ({
		...resting(game, times.press),
		pressed: button,
	});
	switch (act.do) {
		case "select": {
			const frames: Frame[] = [];
			let now = game;
			for (const word of act.words) {
				now = toggleWord(now, word);
				frames.push(resting(now, times.tap));
			}
			return frames;
		}
		case "takeOut":
			return [{ ...resting(toggleWord(game, act.word)), oneAway: true }];
		case "shuffle":
			return [
				pressed("shuffle"),
				resting(shuffleBoard(game, seededRng(SHUFFLE_SEED)), times.move),
			];
		case "tip":
			return [pressed("tip"), resting(askTip(game))];
		case "submit": {
			const guess = game.selected;
			const { state, outcome } = submitGuess(game);
			const sent = [
				pressed("submit"),
				{ ...resting(game, times.bounce), bouncing: guess },
			];
			if (outcome.kind !== "correct") {
				const oneAway = outcome.kind === "one-away";
				const after = { ...resting(state, times.notice), oneAway };
				return [...sent, { ...after, shaking: guess, ms: times.shake }, after];
			}
			const gathered = raiseToTopRow(board(game), guess);
			const moving = {
				...resting(state, times.move),
				solved: solvedGroups(game),
				words: gathered,
				selected: gathered.slice(0, GROUP_SIZE),
			};
			const merging = {
				...moving,
				merging: { group: outcome.group, words: moving.selected },
				words: gathered.slice(GROUP_SIZE),
				selected: [],
				ms: times.merge,
			};
			return [...sent, moving, merging, resting(state)];
		}
	}
}

/** What the tutorial goes through, in order. The kids section has no `kids`. */
export const SCENES = [
	"start",
	"yellow",
	"green",
	"shuffle",
	"doubt",
	"oneAway",
	"clue",
	"pair",
	"category",
	"blue",
	"purple",
	"kinds",
	"calendar",
	"kids",
	"end",
] as const;
export type SceneName = (typeof SCENES)[number];

/** What is played on the board in each scene that has something played. */
function actsOf({ puzzle }: Demo): Partial<Record<SceneName, Act[]>> {
	const [yellow, green, blue, purple] = puzzle.groups;
	const wrong = puzzle.misdirections[0]?.words ?? [];
	const odd = wrong.filter((word) => !blue.words.includes(word));
	const solve = ({ words }: Group): Act[] => [
		{ do: "select", words },
		{ do: "submit" },
	];
	return {
		yellow: solve(yellow),
		green: solve(green),
		shuffle: [{ do: "shuffle" }],
		doubt: [{ do: "select", words: wrong }],
		// Which one it was, the game does not say: the demo does, and goes on without it.
		oneAway: [
			{ do: "submit" },
			...odd.map((word): Act => ({ do: "takeOut", word })),
		],
		clue: [{ do: "tip" }],
		pair: [{ do: "tip" }],
		category: [{ do: "tip" }],
		// The three that were right are still taken.
		blue: [
			{
				do: "select",
				words: blue.words.filter((word) => !wrong.includes(word)),
			},
			{ do: "submit" },
		],
		purple: solve(purple),
	};
}

/** The whole demo, moment by moment: what the board shows in each scene, from its start to its end. */
export function playDemo(
	demo: Demo,
	times: DemoTimes,
): { name: SceneName; frames: Frame[] }[] {
	const acts = actsOf(demo);
	let game = createGame(demo.puzzle);
	return SCENES.map((name) => {
		const frames = [resting(game, times.lead)];
		for (const act of acts[name] ?? []) {
			frames.push(...play(game, act, times));
			game = frames.at(-1)?.game ?? game;
		}
		return { name, frames };
	});
}

/** The names of a group's entries, for who cannot see them. */
export function entryNames({ puzzle }: Demo, words: readonly string[]): string {
	const labels = pictogramLabels(puzzle);
	return words.map((word) => labels?.[word] ?? word).join(", ");
}

/** Where the tutorial is. */
export interface Playhead {
	scene: number;
	/** Which of the scene's moments. */
	beat: number;
	/** Goes on to the next scene by itself. */
	auto: boolean;
	/** Stopped halfway through a scene. */
	held: boolean;
}

export function startAt(auto: boolean): Playhead {
	return { scene: 0, beat: 0, auto, held: false };
}

/** Whether something comes next without a tap. `beats` has the number of moments of each scene. */
export function isRunning(
	{ scene, beat, auto, held }: Playhead,
	beats: readonly number[],
): boolean {
	const unfinished = beat < (beats[scene] ?? 1) - 1;
	return !held && (unfinished || (auto && scene < beats.length - 1));
}

/** The next moment or, after a scene's last one, the next scene. */
export function advance(head: Playhead, beats: readonly number[]): Playhead {
	if (!isRunning(head, beats)) return head;
	return head.beat < (beats[head.scene] ?? 1) - 1
		? { ...head, beat: head.beat + 1 }
		: { ...head, scene: head.scene + 1, beat: 0 };
}

/** `Siguiente` and `Anterior`: the scene plays from its start, also when the rest waits for the player. */
export function goBy(
	head: Playhead,
	by: 1 | -1,
	beats: readonly number[],
): Playhead {
	const scene = Math.min(Math.max(head.scene + by, 0), beats.length - 1);
	return { ...head, scene, beat: 0, held: false };
}

/** `Pausar` stops everything where it is; `Reproducir` goes on from there. */
export function togglePause(head: Playhead): Playhead {
	return { ...head, auto: !head.auto, held: head.auto };
}

/** The group whose bar appears in a scene, if any. */
export function groupOfScene({ puzzle }: Demo, scene: SceneName) {
	const i = (DIFFICULTIES as readonly string[]).indexOf(scene);
	return i === -1 ? undefined : puzzle.groups[i];
}
