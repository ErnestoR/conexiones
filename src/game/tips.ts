import type { Group, Puzzle } from "../data/schema.ts";
import { type GameState, status, unsolvedGroups } from "./engine.ts";

/** What each tip gives, in the order a game gives them: a little more every time. */
export const TIP_KINDS = ["clue", "pair", "category"] as const;

/** A tip the player can see. */
export type Tip =
	| { kind: "clue"; clue: string }
	| { kind: "pair"; words: readonly [string, string] }
	| { kind: "category"; category: string };

export function tipsLeft(state: GameState): number {
	return Math.max(0, TIP_KINDS.length - state.tips.length);
}

/** Uses the next tip, about the easiest group not solved yet. Nothing changes without tips left or after the game. */
export function askTip(state: GameState): GameState {
	const [easiest] = unsolvedGroups(state);
	if (!easiest || status(state) !== "playing" || tipsLeft(state) === 0)
		return state;
	return { ...state, tips: [...state.tips, easiest.difficulty] };
}

/**
 * The two words the second tip marks, the same for every player: the group's
 * first pair that no decoy contains whole. Two words of a decoy would confirm
 * the wrong idea.
 */
export function tipPair(
	{ misdirections }: Puzzle,
	{ words }: Group,
): readonly [string, string] {
	const pairs = words.flatMap((a, i) =>
		words.slice(i + 1).map((b) => [a, b] as const),
	);
	return (
		pairs.find(
			(pair) =>
				!misdirections.some((decoy) =>
					pair.every((word) => decoy.words.includes(word)),
				),
		) ?? [words[0], words[1]]
	);
}

/**
 * The tips given so far whose group is still unsolved, in order. They are all
 * about one group, the easiest left, and gone once the game ends.
 */
export function shownTips(state: GameState): Tip[] {
	if (status(state) !== "playing") return [];
	const unsolved = unsolvedGroups(state);
	return state.tips.flatMap((difficulty, i): Tip[] => {
		const group = unsolved.find((g) => g.difficulty === difficulty);
		if (!group) return [];
		switch (TIP_KINDS[i]) {
			case "clue":
				return [{ kind: "clue", clue: group.clue }];
			case "pair":
				return [{ kind: "pair", words: tipPair(state.puzzle, group) }];
			case "category":
				return [{ kind: "category", category: group.category }];
			default:
				return [];
		}
	});
}

/** How the end screen and the shared text count them; a game played without any says nothing. */
export function tipsUsed(count: number): string {
	return `Pistas usadas: ${count}`;
}
