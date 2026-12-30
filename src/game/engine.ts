import {
	type Difficulty,
	difficultyIndex,
	type Group,
	type Puzzle,
} from "../data/schema.ts";

export const MAX_MISTAKES = 4;
export const GROUP_SIZE = 4;

export type GameStatus = "playing" | "won" | "lost";

/**
 * The guesses are the source of truth. Everything else (solved groups, the
 * remaining board, mistakes, status) is derived from them against the puzzle,
 * so a saved game is just its guesses, the tile order and the tips used.
 */
export interface GameState {
	readonly puzzle: Puzzle;
	/** All 16 words in display order; solved words are filtered out of the board. */
	readonly order: readonly string[];
	readonly selected: readonly string[];
	/** Submitted guesses, each in selection order. */
	readonly guesses: readonly (readonly string[])[];
	/** The group each used tip is about, in the order they were given; the place says which kind of tip it is (see `tips.ts`). */
	readonly tips: readonly Difficulty[];
}

export type SubmitOutcome =
	| { kind: "correct"; group: Group; status: GameStatus }
	| { kind: "one-away"; status: GameStatus }
	| { kind: "wrong"; status: GameStatus }
	| { kind: "repeat" };

export type Rng = () => number;

/** Fisher–Yates shuffle with an injectable random source. */
export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
	const result = [...items];
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		const a = result[i] as T;
		result[i] = result[j] as T;
		result[j] = a;
	}
	return result;
}

/** Small deterministic pseudo-random source for tests. */
export function seededRng(seed: number): Rng {
	let state = seed >>> 0 || 1;
	return () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		state >>>= 0;
		return state / 4294967296;
	};
}

export function allWords(puzzle: Puzzle): string[] {
	return puzzle.groups.flatMap((g) => [...g.words]);
}

/** A new game shows the grid in the order the puzzle author chose. */
export function createGame(puzzle: Puzzle): GameState {
	return { puzzle, order: puzzle.words, selected: [], guesses: [], tips: [] };
}

interface SavedProgress {
	readonly order: readonly string[];
	readonly guesses: readonly (readonly string[])[];
	readonly tips: readonly Difficulty[];
}
type Played = Omit<SavedProgress, "tips">;

const isGuess = (words: readonly string[], guess: readonly string[]) =>
	guess.length === GROUP_SIZE &&
	new Set(guess).size === GROUP_SIZE &&
	guess.every((w) => words.includes(w));

const isWholeOrder = (words: readonly string[], order: readonly string[]) =>
	order.length === words.length &&
	new Set(order).size === words.length &&
	order.every((w) => words.includes(w));

/** Whether all of a save was played on these 16 words. */
export function isPlayedOn(
	words: readonly string[],
	{ order, guesses }: Played,
): boolean {
	return (
		isWholeOrder(words, order) &&
		guesses.every((guess) => isGuess(words, guess))
	);
}

/**
 * Whether a save is of this puzzle, so that the game can go on from it. A
 * replaced puzzle keeps its number, so the save found under that number can be
 * another puzzle's. One that has lost its order is known by its first guess.
 */
export function savedGameFits(puzzle: Puzzle, saved: Played): boolean {
	const words = allWords(puzzle);
	const [first] = saved.guesses;
	return (
		isWholeOrder(words, saved.order) ||
		(saved.order.every((w) => words.includes(w)) &&
			first !== undefined &&
			isGuess(words, first))
	);
}

/** Rebuilds a game from persisted data, up to the first guess that is none on this puzzle, or a fresh one when the data is not this puzzle's. */
export function restoreGame(puzzle: Puzzle, saved: SavedProgress): GameState {
	const game = createGame(puzzle);
	if (!savedGameFits(puzzle, saved)) return game;
	const { order, guesses, tips } = saved;
	const words = allWords(puzzle);
	const odd = guesses.findIndex((guess) => !isGuess(words, guess));
	return {
		...game,
		order: isWholeOrder(words, order) ? order : game.order,
		guesses: odd === -1 ? guesses : guesses.slice(0, odd),
		tips,
	};
}

export function groupOf(puzzle: Puzzle, word: string): Group {
	const group = puzzle.groups.find((g) => g.words.includes(word));
	if (!group) throw new Error(`"${word}" is not in puzzle ${puzzle.id}`);
	return group;
}

/** The group a guess completes, if any. */
export function matchGroup(
	puzzle: Puzzle,
	guess: readonly string[],
): Group | undefined {
	return puzzle.groups.find(
		(g) =>
			guess.length === GROUP_SIZE && guess.every((w) => g.words.includes(w)),
	);
}

/** Solved groups in the order they were solved. */
export function solvedGroups(state: GameState): Group[] {
	const solved: Group[] = [];
	for (const guess of state.guesses) {
		const group = matchGroup(state.puzzle, guess);
		if (group) solved.push(group);
	}
	return solved;
}

export function mistakesMade(state: GameState): number {
	return state.guesses.filter((guess) => !matchGroup(state.puzzle, guess))
		.length;
}

export function mistakesLeft(state: GameState): number {
	return Math.max(0, MAX_MISTAKES - mistakesMade(state));
}

export function status(state: GameState): GameStatus {
	if (solvedGroups(state).length === state.puzzle.groups.length) return "won";
	if (mistakesMade(state) >= MAX_MISTAKES) return "lost";
	return "playing";
}

/** Unsolved words in display order. */
export function board(state: GameState): string[] {
	const solvedWords = new Set(solvedGroups(state).flatMap((g) => g.words));
	return state.order.filter((w) => !solvedWords.has(w));
}

/** Groups not yet solved, easiest first. Used to reveal the answers after a loss. */
export function unsolvedGroups(state: GameState): Group[] {
	const solved = new Set(solvedGroups(state));
	return [...state.puzzle.groups]
		.filter((g) => !solved.has(g))
		.sort(
			(a, b) => difficultyIndex(a.difficulty) - difficultyIndex(b.difficulty),
		);
}

export function toggleWord(state: GameState, word: string): GameState {
	if (status(state) !== "playing" || !board(state).includes(word)) return state;
	if (state.selected.includes(word)) {
		return { ...state, selected: state.selected.filter((w) => w !== word) };
	}
	if (state.selected.length >= GROUP_SIZE) return state;
	return { ...state, selected: [...state.selected, word] };
}

export function clearSelection(state: GameState): GameState {
	return state.selected.length === 0 ? state : { ...state, selected: [] };
}

export function shuffleBoard(
	state: GameState,
	rng: Rng = Math.random,
): GameState {
	return { ...state, order: shuffle(state.order, rng) };
}

/**
 * Swaps `raised` into the first row of `words`. Each raised word below the
 * row trades places with the first non-raised word in the row, so every other
 * tile keeps its place; raised words already in the row stay where they are.
 * This is where a solved group gathers before it collapses into its bar.
 */
export function raiseToTopRow(
	words: readonly string[],
	raised: readonly string[],
): string[] {
	const result = [...words];
	const isRaised = (w: string | undefined) =>
		w !== undefined && raised.includes(w);
	let from = GROUP_SIZE;
	for (let slot = 0; slot < Math.min(GROUP_SIZE, result.length); slot++) {
		if (isRaised(result[slot])) continue;
		while (from < result.length && !isRaised(result[from])) from++;
		if (from >= result.length) break;
		const incoming = result[from] as string;
		result[from] = result[slot] as string;
		result[slot] = incoming;
		from++;
	}
	return result;
}

/** Applies `raiseToTopRow` to the unsolved board and writes it back into `order`; solved words keep their slots. */
function raiseInOrder(state: GameState, words: readonly string[]): string[] {
	const visible = board(state);
	const raised = raiseToTopRow(visible, words);
	const visibleSet = new Set(visible);
	let i = 0;
	return state.order.map((w) =>
		visibleSet.has(w) ? (raised[i++] as string) : w,
	);
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((w) => b.includes(w));
}

/** How many words of the guess fall in its best-matching group. */
export function bestOverlap(puzzle: Puzzle, guess: readonly string[]): number {
	return Math.max(
		...puzzle.groups.map(
			(g) => guess.filter((w) => g.words.includes(w)).length,
		),
	);
}

/**
 * Records the selection as a guess. A correct guess clears the selection and
 * raises its words to the first row of the board, where their bar will sit. A
 * wrong guess keeps the selection so the player can adjust it, unless it was
 * the last mistake: a finished game has nothing selected.
 */
export function submitGuess(state: GameState): {
	state: GameState;
	outcome: SubmitOutcome;
} {
	if (status(state) !== "playing" || state.selected.length !== GROUP_SIZE) {
		return { state, outcome: { kind: "wrong", status: status(state) } };
	}
	const guess = state.selected;
	if (state.guesses.some((previous) => sameSet(previous, guess))) {
		return { state, outcome: { kind: "repeat" } };
	}
	const guesses = [...state.guesses, guess];
	const group = matchGroup(state.puzzle, guess);
	if (group) {
		const next: GameState = {
			...state,
			order: raiseInOrder(state, guess),
			selected: [],
			guesses,
		};
		return {
			state: next,
			outcome: { kind: "correct", group, status: status(next) },
		};
	}
	const wrong: GameState = { ...state, guesses };
	const nextStatus = status(wrong);
	const next: GameState =
		nextStatus === "playing" ? wrong : { ...wrong, selected: [] };
	const kind =
		bestOverlap(state.puzzle, guess) === GROUP_SIZE - 1 ? "one-away" : "wrong";
	return { state: next, outcome: { kind, status: nextStatus } };
}

/** Difficulty of each guessed word, row by row, for the emoji share grid. */
export function guessDifficulties(state: GameState): Difficulty[][] {
	return state.guesses.map((guess) =>
		guess.map((w) => groupOf(state.puzzle, w).difficulty),
	);
}
