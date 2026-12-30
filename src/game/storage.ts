// The small zod: the game downloads it, and the whole one is 20 KB more.
import * as z from "zod/mini";
import { DIFFICULTIES } from "~/data/schema";
import type { StreakDay } from "./daily";
import { isPlayedOn } from "./engine";
import { find, replace, storage, write } from "./saves";
import { TIP_KINDS } from "./tips";

const count = z.int().check(z.nonnegative());
const words = z.array(z.string());
const tip = z.enum(DIFFICULTIES);

/** Loose, here and in the stats: a field that a newer version adds without a new `v` stays in the save. */
const savedGameSchema = z.looseObject({
	v: z.literal(1),
	order: words,
	guesses: z.array(words),
	/** The group each used tip was about, in order. Games saved before tips existed have none. */
	tips: z._default(z.array(tip).check(z.maxLength(TIP_KINDS.length)), []),
	/** Set once the finished game has been counted in the stats. */
	recorded: z._default(z.boolean(), false),
	/** How many times the player had erased their progress. */
	resets: z._default(count, 0),
});
type Saved = z.infer<typeof savedGameSchema>;
export type SavedGame = Pick<
	Saved,
	"v" | "order" | "guesses" | "tips" | "recorded"
>;

const statsSchema = z.looseObject({
	v: z.literal(1),
	played: count,
	won: count,
	currentStreak: count,
	maxStreak: count,
	/** Day number of the last day that was won, for streaks. */
	lastWonDay: z.nullable(z.int()),
});
export type Stats = Pick<
	z.infer<typeof statsSchema>,
	"v" | "played" | "won" | "currentStreak" | "maxStreak" | "lastWonDay"
>;

export const EMPTY_STATS: Stats = {
	v: 1,
	played: 0,
	won: 0,
	currentStreak: 0,
	maxStreak: 0,
	lastWonDay: null,
};

/** What `schema` reads, or `other`. */
const valid = <T>(schema: z.ZodMiniType<T>, value: unknown, other: T): T => {
	const { success, data } = schema.safeParse(value);
	return success ? data : other;
};

/** Up to the first one that is odd: what the player did before it is still what they did. */
function upToOdd<T>(schema: z.ZodMiniType<T>, items: unknown): T[] {
	if (!Array.isArray(items)) return [];
	const odd = items.findIndex((item) => !schema.safeParse(item).success);
	return odd === -1 ? items : items.slice(0, odd);
}

/** The guesses are the game: without them there is none. Without an order, the board has the puzzle's (`restoreGame`). */
function rescueGame(saved: Record<string, unknown>): Saved | undefined {
	const { order, guesses, tips, recorded, resets = 0 } = saved;
	if (!Array.isArray(guesses)) return undefined;
	return {
		v: 1,
		order: valid(words, order, []),
		guesses: upToOdd(words, guesses),
		tips: upToOdd(tip, tips).slice(0, TIP_KINDS.length),
		// When in doubt it was counted, so that it is never counted twice.
		recorded: Boolean(recorded),
		// The reset deletes every game, so one that is here is from after it, unless it says otherwise.
		resets: valid(count, resets, Number.POSITIVE_INFINITY),
	};
}

/** Each number on its own. One that is odd starts from the least that the others tell. */
function rescueStats(saved: Record<string, unknown>): Stats {
	const won = valid(count, saved.won, 0);
	const currentStreak = valid(count, saved.currentStreak, 0);
	return {
		v: 1,
		played: Math.max(valid(count, saved.played, 0), won),
		won,
		currentStreak,
		maxStreak: Math.max(valid(count, saved.maxStreak, 0), currentStreak),
		lastWonDay: valid(z.nullable(z.int()), saved.lastWonDay, null),
	};
}

/**
 * Nothing also for a game from before the player erased their progress, which
 * another tab can have saved in the same moment. Without the count, lost or
 * damaged, no game is from before.
 */
function findGame(puzzleId: number) {
	const found = find(`puzzle:${puzzleId}`, savedGameSchema, rescueGame);
	return found.value && found.value.resets < loadResets() ? {} : found;
}

const findStats = () => find("stats", statsSchema, rescueStats);

export function loadGame(puzzleId: number): SavedGame | null {
	const { value } = findGame(puzzleId);
	if (!value) return null;
	const { resets, ...game } = value;
	return game;
}

/** Null when a newer version of the game saved them: nothing is known of them, and nothing is saved over them. */
export function loadStats(): Stats | null {
	const { newer, value = EMPTY_STATS } = findStats();
	return newer ? null : value;
}

/** Whether a newer version of the game has saved this puzzle. What is played here is not saved over it. */
export function isFromNewer(puzzleId: number): boolean {
	return findGame(puzzleId).newer ?? false;
}

/** How many times the player has erased their progress on this device. */
export function loadResets(): number {
	return find("resets", count).value ?? 0;
}

/**
 * The only way to save progress, for a game from the moment it opens until the
 * player erases their progress. After that it saves nothing: the game can still
 * be open in a tab that has not noticed, and would bring itself back.
 */
export function openProgress() {
	const resets = loadResets();
	const isOpen = () => loadResets() === resets;
	return {
		saveGame: (puzzleId: number, game: SavedGame) => {
			if (!isOpen()) return;
			const found = findGame(puzzleId);
			const { value } = found;
			// Another puzzle's, or with a word that is in none: not all of it goes on in this game.
			const fits = !value || isPlayedOn(game.order, value);
			replace(`puzzle:${puzzleId}`, fits ? found : { odd: true }, {
				...(fits && value),
				...game,
				resets,
			});
		},
		saveStats: (stats: Stats) => {
			if (isOpen()) replace("stats", findStats(), stats);
		},
	};
}

const progressKeys = () =>
	Object.keys(storage() ?? {}).filter((key) =>
		/^conexiones:(stats$|puzzle:)/.test(key),
	);

/** Whether there is anything on the device that was played, and that can be reached. */
export const hasProgress = () => progressKeys().length > 0;

/** Deletes every game and the stats, of both sections, for the `resets`th time, with all that was set aside or came from a newer version. The settings and the tutorials that were seen stay. */
export function eraseProgress(resets: number): void {
	for (const key of progressKeys()) storage()?.removeItem(key);
	// Last: there is room for it now, and a tab that hears of it finds the rest gone. Over whatever is there: an odd count tells nothing of what was played, and a reset has to be counted.
	write("resets", `${resets}`);
}

/** Something that the player chose, or that the page has shown them. */
function choice<T>(key: string, schema: z.ZodMiniType<T>, other: T) {
	return {
		load: () => find(key, schema).value ?? other,
		save: (value: T) => replace(key, find(key, schema), value),
	};
}

/** The sound switch: on until the player turns it off. */
export const { load: loadSoundOn, save: saveSoundOn } = choice(
	"sound",
	z.boolean(),
	true,
);

/** What the player chose for the colors of the page: `system` is the device's own light or dark mode. */
export const APPEARANCES = ["light", "dark", "system"] as const;
export type Appearance = (typeof APPEARANCES)[number];

export const { load: loadAppearance, save: saveAppearance } = choice(
	"appearance",
	z.enum(APPEARANCES),
	"system",
);

/** The whole key: the top of every page reads it too, before any module is there. */
export const APPEARANCE_KEY = "conexiones:appearance";

/** The two games that a phone can be shared by. Each has a tutorial of its own. */
export type Section = "ordinary" | "kids";

const tutorialSeen = (section: Section) =>
	choice(section === "kids" ? "tutorial:kids" : "tutorial", z.boolean(), false);

/** Whether the section has already decided if its tutorial opens by itself. */
export function loadTutorialSeen(section: Section): boolean {
	return tutorialSeen(section).load();
}

export function saveTutorialSeen(section: Section): void {
	tutorialSeen(section).save(true);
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
