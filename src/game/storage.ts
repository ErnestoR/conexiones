import { z } from "zod";
import { DIFFICULTIES } from "~/data/schema";
import { TIP_KINDS } from "./tips";

const PREFIX = "conexiones:";

const savedGameSchema = z.object({
	v: z.literal(1),
	order: z.array(z.string()),
	guesses: z.array(z.array(z.string())),
	/** The group each used tip was about, in order. Games saved before tips existed have none, and broken ones never cost the rest of the game. */
	tips: z.array(z.enum(DIFFICULTIES)).max(TIP_KINDS.length).catch([]),
	/** Set once the finished game has been counted in the stats. */
	recorded: z.boolean().default(false),
});
export type SavedGame = z.infer<typeof savedGameSchema>;

const statsSchema = z.object({
	v: z.literal(1),
	played: z.number().int().nonnegative(),
	won: z.number().int().nonnegative(),
	currentStreak: z.number().int().nonnegative(),
	maxStreak: z.number().int().nonnegative(),
	/** Day number of the last daily puzzle that was won, for streaks. */
	lastWonDay: z.number().int().nullable(),
});
export type Stats = z.infer<typeof statsSchema>;

export const EMPTY_STATS: Stats = {
	v: 1,
	played: 0,
	won: 0,
	currentStreak: 0,
	maxStreak: 0,
	lastWonDay: null,
};

function storage(): Storage | null {
	try {
		return typeof window !== "undefined" ? window.localStorage : null;
	} catch {
		return null;
	}
}

function read<T>(key: string, schema: z.ZodType<T>): T | null {
	const raw = storage()?.getItem(PREFIX + key);
	if (!raw) return null;
	try {
		const parsed = schema.safeParse(JSON.parse(raw));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

function write(key: string, value: unknown): void {
	try {
		storage()?.setItem(PREFIX + key, JSON.stringify(value));
	} catch {
		// Storage full or disabled: the game still works for this session.
	}
}

export function loadGame(puzzleId: number): SavedGame | null {
	return read(`puzzle:${puzzleId}`, savedGameSchema);
}

export function saveGame(puzzleId: number, game: SavedGame): void {
	write(`puzzle:${puzzleId}`, game);
}

export function loadStats(): Stats {
	return read("stats", statsSchema) ?? EMPTY_STATS;
}

export function saveStats(stats: Stats): void {
	write("stats", stats);
}

/** The sound switch: on until the player turns it off. */
export function loadSoundOn(): boolean {
	return read("sound", z.boolean()) ?? true;
}

export function saveSoundOn(on: boolean): void {
	write("sound", on);
}

/**
 * Counts a finished game. Streaks only follow daily puzzles: a win on day N
 * extends a streak whose last win was day N-1, any loss resets it.
 */
export function recordResult(
	stats: Stats,
	result: { won: boolean; dailyDay: number | null },
): Stats {
	const next: Stats = {
		...stats,
		played: stats.played + 1,
		won: stats.won + (result.won ? 1 : 0),
	};
	if (result.dailyDay === null) return next;
	if (!result.won) return { ...next, currentStreak: 0 };
	if (stats.lastWonDay === result.dailyDay) return next;
	const continues =
		stats.lastWonDay !== null && result.dailyDay - stats.lastWonDay === 1;
	const currentStreak = continues ? stats.currentStreak + 1 : 1;
	return {
		...next,
		currentStreak,
		maxStreak: Math.max(stats.maxStreak, currentStreak),
		lastWonDay: result.dailyDay,
	};
}
