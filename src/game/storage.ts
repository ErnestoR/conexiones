// The small zod: the game downloads it, and the whole one is 20 KB more.
import * as z from "zod/mini";
import { DIFFICULTIES } from "~/data/schema";
import type { StreakDay } from "./daily";
import { TIP_KINDS } from "./tips";

const PREFIX = "conexiones:";

const savedGameSchema = z.object({
	v: z.literal(1),
	order: z.array(z.string()),
	guesses: z.array(z.array(z.string())),
	/** The group each used tip was about, in order. Games saved before tips existed have none, and broken ones never cost the rest of the game. */
	tips: z.catch(
		z.array(z.enum(DIFFICULTIES)).check(z.maxLength(TIP_KINDS.length)),
		[],
	),
	/** Set once the finished game has been counted in the stats. */
	recorded: z._default(z.boolean(), false),
});
export type SavedGame = z.infer<typeof savedGameSchema>;

const count = z.int().check(z.nonnegative());
const statsSchema = z.object({
	v: z.literal(1),
	played: count,
	won: count,
	currentStreak: count,
	maxStreak: count,
	/** Day number of the last day that was won, for streaks. */
	lastWonDay: z.nullable(z.int()),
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

function read<T>(key: string, schema: z.ZodMiniType<T>): T | null {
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

/** The two games that a phone can be shared by. Each has a tutorial of its own. */
export type Section = "ordinary" | "kids";

const tutorialKey = (section: Section) =>
	section === "kids" ? "tutorial:kids" : "tutorial";

/** Whether the section has already decided if its tutorial opens by itself. */
export function loadTutorialSeen(section: Section): boolean {
	return read(tutorialKey(section), z.boolean()) ?? false;
}

export function saveTutorialSeen(section: Section): void {
	write(tutorialKey(section), true);
}

/** A finished game that counts for the streak. */
export interface DailyResult extends StreakDay {
	/** Every puzzle of that day is finished, so this was the last chance to win it. */
	over: boolean;
}

/**
 * Counts a finished game. Streaks only follow daily puzzles, by days: the first
 * win of a day adds it to the streak when the day before it was won too, and a
 * loss breaks the streak only once the day has no puzzle left to win it with.
 * On a day with one puzzle that is: a win adds one, a loss resets.
 */
export function recordResult(
	stats: Stats,
	{ won, daily }: { won: boolean; daily: DailyResult | null },
): Stats {
	const next: Stats = {
		...stats,
		played: stats.played + 1,
		won: stats.won + (won ? 1 : 0),
	};
	const last = stats.lastWonDay ?? Number.NEGATIVE_INFINITY;
	if (daily === null || last >= daily.day) return next;
	if (!won) return daily.over ? { ...next, currentStreak: 0 } : next;
	const continues = daily.before !== null && last >= daily.before;
	const currentStreak = continues ? stats.currentStreak + 1 : 1;
	return {
		...next,
		currentStreak,
		maxStreak: Math.max(stats.maxStreak, currentStreak),
		lastWonDay: daily.day,
	};
}
