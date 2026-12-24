import { eventDays } from "~/game/daily";
import rotationFile from "../../puzzles/rotation.json";
import { playableRotation, rotationSchema } from "./rotation";
import { type Puzzle, playablePuzzles, puzzleSchema } from "./schema";

/**
 * Every puzzle file in `puzzles/`, sorted by name: the archive's order.
 * `pnpm validate:puzzles` (part of `pnpm check`) guarantees the files parse.
 */
const files = import.meta.glob(
	["../../puzzles/*.json", "!../../puzzles/rotation.json"],
	{ eager: true, import: "default" },
);

export const puzzles: readonly Puzzle[] = playablePuzzles(
	Object.keys(files)
		.sort((a, b) => a.localeCompare(b))
		.map((path) => puzzleSchema.parse(files[path])),
);

/** Which puzzle is each day's, except on the days of `events`; ask both with `dailyPuzzleId`. */
export const rotation = playableRotation(
	rotationSchema.parse(rotationFile),
	puzzles.filter((puzzle) => !puzzle.theme).map((puzzle) => puzzle.id),
);

export const events = eventDays(puzzles);
