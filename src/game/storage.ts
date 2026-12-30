// The small zod: the game downloads it, and the whole one is 20 KB more.
import * as z from "zod/mini";
import { DIFFICULTIES } from "~/data/schema";
import type { StreakDay } from "./daily";
import { TIP_KINDS } from "./tips";

const PREFIX = "conexiones:";

const count = z.int().check(z.nonnegative());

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
	/** How many times the player had erased their progress. */
	resets: z._default(count, 0),
});
export type SavedGame = Omit<z.infer<typeof savedGameSchema>, "resets">;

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

/**
 * Null also for a game from before the player erased their progress, which
 * another tab can have saved in the same moment. Without the count, lost or
 * damaged, no game is from before.
 */
export function loadGame(puzzleId: number): SavedGame | null {
	const saved = read(`puzzle:${puzzleId}`, savedGameSchema);
	if (!saved) return null;
	const { resets, ...game } = saved;
	return resets >= loadResets() ? game : null;
}

export function loadStats(): Stats {
	return read("stats", statsSchema) ?? EMPTY_STATS;
}

/** How many times the player has erased their progress on this device. */
export function loadResets(): number {
	return read("resets", count) ?? 0;
}

/**
 * The only way to save progress, for a game from the moment it opens until the
 * player erases their progress. After that it saves nothing: the game can still
 * be open in a tab that has not noticed, and would bring itself back.
 */
export function openProgress() {
	const resets = loadResets();
	const save = (key: string, value: unknown) => {
		if (loadResets() === resets) write(key, value);
	};
	return {
		saveGame: (puzzleId: number, game: SavedGame) =>
			save(`puzzle:${puzzleId}`, { ...game, resets }),
		saveStats: (stats: Stats) => save("stats", stats),
	};
}

/** Deletes every game and the stats, of both sections, for the `resets`th time. The settings and the tutorials that were seen stay. */
export function eraseProgress(resets: number): void {
	const saved = storage();
	for (const key of Object.keys(saved ?? {}))
		if (key === `${PREFIX}stats` || key.startsWith(`${PREFIX}puzzle:`))
			saved?.removeItem(key);
	// Last: there is room for it now, and a tab that hears of it finds the rest gone.
	write("resets", resets);
}

/** The sound switch: on until the player turns it off. */
export function loadSoundOn(): boolean {
	return read("sound", z.boolean()) ?? true;
}

export function saveSoundOn(on: boolean): void {
	write("sound", on);
}

/** What the player chose for the colors of the page: `system` is the device's own light or dark mode. */
export const APPEARANCES = ["light", "dark", "system"] as const;
export type Appearance = (typeof APPEARANCES)[number];

/** The whole key: the top of every page reads it too, before any module is there. */
export const APPEARANCE_KEY = `${PREFIX}appearance`;

export function loadAppearance(): Appearance {
	return read("appearance", z.enum(APPEARANCES)) ?? "system";
}

export function saveAppearance(appearance: Appearance): void {
	write("appearance", appearance);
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
