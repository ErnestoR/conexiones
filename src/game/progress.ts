import type { Puzzle } from "~/data/schema";
import { type GameState, type GameStatus, restoreGame, status } from "./engine";
import { loadGame } from "./storage";

/** How far a player is with a puzzle, on this device. */
export type Progress = "none" | GameStatus;

export function progressIn(game: GameState): Progress {
	return game.guesses.length === 0 && game.tips.length === 0
		? "none"
		: status(game);
}

/** Whether anything was played of a puzzle on this device: opening one saves it too, but without a guess or a tip. Needs only its number, unlike how far the player got. */
export function isStarted(id: number): boolean {
	const saved = loadGame(id);
	return saved !== null && saved.guesses.length + saved.tips.length > 0;
}

/** The progress that is saved. Another puzzle's save under this number counts as none (see `restoreGame`). */
export function progressOf(puzzle: Puzzle): Progress {
	const saved = loadGame(puzzle.id);
	return saved ? progressIn(restoreGame(puzzle, saved)) : "none";
}

export function isFinished(progress: Progress): boolean {
	return progress === "won" || progress === "lost";
}

/** Where a day starts: its first puzzle that is not finished, or its first when all are. */
export function firstUnfinished(day: readonly Puzzle[]): Puzzle | undefined {
	return day.find((puzzle) => !isFinished(progressOf(puzzle))) ?? day[0];
}
