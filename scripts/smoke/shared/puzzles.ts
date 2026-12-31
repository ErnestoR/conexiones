// The puzzles of `puzzles/`, their days, and what is saved of a game.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { puzzleSchema } from "../../../src/data/puzzleFile.ts";
import {
	type ArchiveFilter,
	type DifficultyTier,
	isKids,
	type PictogramPuzzle,
	type Puzzle,
	playablePuzzles,
	puzzleType,
	TIER_NAMES,
} from "../../../src/data/schema.ts";
import { monthOf } from "../../../src/game/calendar.ts";
import {
	currentDate,
	dateOf,
	dayOf,
	puzzlesOn,
} from "../../../src/game/daily.ts";
import { PUZZLES_DIR, puzzleFileNames } from "../../puzzle-files.ts";
import { expect } from "./basics.ts";

// Same selection rule as the app: placeholders (900-999) only while no real puzzle exists.
export const allPuzzles: Puzzle[] = await Promise.all(
	puzzleFileNames().map(async (name) =>
		puzzleSchema.parse(
			JSON.parse(await readFile(join(PUZZLES_DIR, name), "utf8")),
		),
	),
);
export const everyPlayable = playablePuzzles(allPuzzles);
/** The ordinary puzzles: the ones of the home page and the archive. */
export const playable = everyPlayable.filter((p) => !isKids(p));
export const kidsPuzzles = everyPlayable.filter(isKids);
/** Where each puzzle opens. */
export const pathOf = (p: Puzzle) =>
	`/${isKids(p) ? "ninos" : "rompecabezas"}/${p.id}`;
export const dates = [...new Set(playable.map((p) => p.date))].sort();
export const lastDay = dayOf(dates.at(-1) as string);
/** The first day after them all: until the next deploy, it shows the latest ones. */
export const nextDay = lastDay + 1;
export const noonOf = (day: number) => new Date(`${dateOf(day)}T12:00`);
export const midnightOf = (day: number) => new Date(`${dateOf(day)}T00:00`);
/** The puzzles that a day shows, in their order: its own, or the latest ones before it. */
export const puzzlesFor = (day: number) =>
	puzzlesOn(playable, currentDate(playable, day) ?? "");
/** The one it starts on when none has been played. */
export const todayId = (day: number) => puzzlesFor(day)[0]?.id;
export const typeName = (p: Puzzle) => {
	const type = puzzleType(p);
	const name = type === "pictogram" ? "pictogramas" : TIER_NAMES[type];
	return name.charAt(0).toUpperCase() + name.slice(1);
};
const firstPlayable = playable[0];
expect(firstPlayable, "puzzles/ must contain at least one puzzle");
// Narrowed here so the journey functions below see a defined puzzle too.
export const puzzle = firstPlayable;
export const other = playable[1] ?? puzzle;
export const missingId = Math.max(...allPuzzles.map((p) => p.id)) + 1;
export const [yellow, green, blue, purple] = puzzle.groups;
/** Playable puzzles per tier; a tier may be empty. */
export const byTier: Record<DifficultyTier, Puzzle[]> = {
	easy: [],
	medium: [],
	hard: [],
};
for (const p of playable) byTier[p.difficulty].push(p);
/** What each archive filter should list. A pictogram puzzle is listed twice: under its tier and under `Pictogramas`. */
export const listedUnder: Record<ArchiveFilter, Puzzle[]> = {
	...byTier,
	pictogram: playable.filter((p) => p.tiles === "pictogram"),
};
/** The first pictogram special, if any: every tile a glyph named by its label. */
export const pictogram =
	playable.find((p): p is PictogramPuzzle => p.tiles === "pictogram") ?? null;

/** What an archive row reads in each state. */
export const ARCHIVE_STATES = {
	none: "Sin jugar",
	playing: "En curso",
	won: "Resuelto",
	lost: "Fallido",
} as const;
export type ArchiveState = keyof typeof ARCHIVE_STATES;

/** The localStorage entry that puts `p` in `state`. */
export function savedGame(p: Puzzle, state: ArchiveState): [string, string][] {
	if (state === "none") return [];
	const solve = p.groups.map((group) => group.words);
	const wrong = p.groups.map((group, i) => [
		...group.words.slice(0, 3),
		p.groups[(i + 1) % 4]?.words[0],
	]);
	const guesses =
		state === "won" ? solve : state === "lost" ? wrong : wrong.slice(0, 1);
	return [
		[
			`conexiones:puzzle:${p.id}`,
			JSON.stringify({
				v: 1,
				order: p.words,
				guesses,
				recorded: state !== "playing",
			}),
		],
	];
}

export function monthFileOf(p: Puzzle): string {
	return `${isKids(p) ? "kids" : "puzzles"}-${monthOf(p.date)}`;
}

/** The last day of a month that has puzzles, and so has the day after it; for both sections. */
export function monthEnd(): number | undefined {
	const date = dates.find((d) => {
		const next = dateOf(dayOf(d) + 1);
		return (
			monthOf(next) !== monthOf(d) &&
			dates.includes(next) &&
			[d, next].every((date) => kidsPuzzles.some((p) => p.date === date))
		);
	});
	return date ? dayOf(date) : undefined;
}
