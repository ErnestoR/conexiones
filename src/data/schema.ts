import type { z } from "zod";
import type { playerSchema } from "./puzzleFile.ts";

/** Group difficulties in display order, easiest first. */
export const DIFFICULTIES = ["yellow", "green", "blue", "purple"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY_NAMES: Record<Difficulty, string> = {
	yellow: "amarillo",
	green: "verde",
	blue: "azul",
	purple: "morado",
};

export const DIFFICULTY_EMOJI: Record<Difficulty, string> = {
	yellow: "🟨",
	green: "🟩",
	blue: "🟦",
	purple: "🟪",
};

export function difficultyIndex(difficulty: Difficulty): number {
	return DIFFICULTIES.indexOf(difficulty);
}

/** Puzzle-level difficulty tier, easiest first. The generator stamps it; the indicator lights one bar per step. */
export const DIFFICULTY_TIERS = ["easy", "medium", "hard"] as const;
export type DifficultyTier = (typeof DIFFICULTY_TIERS)[number];

export const TIER_NAMES: Record<DifficultyTier, string> = {
	easy: "fácil",
	medium: "media",
	hard: "difícil",
};

/** What the 16 tiles show: each entry as a word, or each entry as one emoji glyph drawn in the pictogram font. */
export const TILE_KINDS = ["text", "pictogram"] as const;
export type TileKind = (typeof TILE_KINDS)[number];

/** Pictogram puzzles are always published at this tier. */
export const PICTOGRAM_TIER = "medium" satisfies DifficultyTier;

/** Whom a puzzle is for, when it is not for everybody. A file without `audience` is an ordinary puzzle. */
export const AUDIENCES = ["kids"] as const;
export type Audience = (typeof AUDIENCES)[number];

/** Kids puzzles are always published at this tier, also with pictograms. */
export const KIDS_TIER = "easy" satisfies DifficultyTier;

export function isKids({
	audience,
}: {
	audience?: Audience | undefined;
}): boolean {
	return audience === "kids";
}

/** The first day of the calendar. An earlier date is a slip, such as the wrong year. */
export const FIRST_DATE = "2026-12-01";

/** The kinds of ordinary puzzle a day can have, at most one of each, in the order a day plays them. */
export const PUZZLE_TYPES = [...DIFFICULTY_TIERS, "pictogram"] as const;
export type PuzzleType = (typeof PUZZLE_TYPES)[number];

/** The types that make a day complete. A hard puzzle with a date plays like the others, but a day without one lacks nothing. */
export const DAILY_TYPES = [
	"easy",
	"medium",
	"pictogram",
] as const satisfies readonly PuzzleType[];

/** An ordinary puzzle's type. A pictogram puzzle's is `pictogram`, never its tier. */
export function puzzleType({
	difficulty,
	tiles = "text",
}: {
	difficulty: DifficultyTier;
	tiles?: TileKind | undefined;
}): PuzzleType {
	return tiles === "pictogram" ? tiles : difficulty;
}

/** Everything a day has at most one of: the ordinary types and one kids puzzle, with words or pictograms. */
export const DAY_TYPES = [...PUZZLE_TYPES, "kids"] as const;
export type DayType = (typeof DAY_TYPES)[number];

/** The place that a puzzle takes in its day. A kids puzzle never takes the day's easy or pictogram one. */
export function dayType(
	puzzle: Parameters<typeof puzzleType>[0] & Parameters<typeof isKids>[0],
): DayType {
	return isKids(puzzle) ? "kids" : puzzleType(puzzle);
}

/** What the archive can be narrowed to, in chip order. Unlike a type, a tier's filter lists its pictogram puzzles too. */
export const ARCHIVE_FILTERS = PUZZLE_TYPES;
export type ArchiveFilter = PuzzleType;

/** Each filter's value in the archive's `dificultad` search param. */
export const FILTER_SLUGS: Record<ArchiveFilter, string> = {
	easy: "facil",
	medium: "media",
	hard: "dificil",
	pictogram: "pictogramas",
};

/** A puzzle as the game knows it, without the editor's notes that its file has (`PuzzleFile`). */
export type Puzzle = z.infer<typeof playerSchema>;
export type Group = Puzzle["groups"][number];
export type PictogramPuzzle = Extract<Puzzle, { tiles: "pictogram" }>;

/** What the index has of a puzzle: its number, its day and its kind, and nothing of what is in it. The app has the cards of all the puzzles, the later ones too. */
export type PuzzleCard = Pick<
	Puzzle,
	"id" | "audience" | "date" | "difficulty" | "tiles" | "theme"
>;

export function cardOf({
	id,
	audience,
	date,
	difficulty,
	tiles,
	theme,
}: Puzzle): PuzzleCard {
	return { id, audience, date, difficulty, tiles, theme };
}

/** The name of the file with what is in a puzzle: each month has one, and another for its kids puzzles. */
export type MonthFile = `${"puzzles" | "kids"}-${string}`;

export function monthFile({
	audience,
	date,
}: Pick<PuzzleCard, "audience" | "date">): MonthFile {
	return `${isKids({ audience }) ? "kids" : "puzzles"}-${date.slice(0, 7)}`;
}

/** The glyph names of a pictogram puzzle; null for a text puzzle, whose tiles show the words themselves. */
export function pictogramLabels(
	puzzle: Puzzle,
): Readonly<Record<string, string>> | null {
	return puzzle.tiles === "pictogram" ? puzzle.labels : null;
}

/** Puzzle number encoded in a file name such as `puzzles/007.json`. */
export function idFromFilename(file: string): number | null {
	const match = /(^|[\\/])(\d{3})\.json$/.exec(file);
	return match?.[2] ? Number(match[2]) : null;
}

/** Ids 900-999 are development placeholders; the real set uses lower numbers. */
export const PLACEHOLDER_IDS = { min: 900, max: 999 } as const;

export function isPlaceholderId(id: number): boolean {
	return id >= PLACEHOLDER_IDS.min && id <= PLACEHOLDER_IDS.max;
}

/**
 * The puzzles players get. Placeholders are only used while there are no real
 * puzzles, so the development set keeps working and disappears on its own once
 * the real set lands.
 */
export function playablePuzzles<T extends { id: number }>(
	all: readonly T[],
): readonly T[] {
	const real = all.filter((p) => !isPlaceholderId(p.id));
	return real.length > 0 ? real : all;
}

export function filenameForId(id: number): string {
	return `${String(id).padStart(3, "0")}.json`;
}
