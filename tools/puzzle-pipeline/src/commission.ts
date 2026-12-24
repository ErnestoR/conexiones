import { readFileSync } from "node:fs";
import { z } from "zod";
import { ConfigError } from "./config.js";
import type { Puzzle } from "./schema/puzzle.js";

/** What the pipeline needs of an entry of the app's theme list (`src/data/themes.json`); its look stays with the app. */
const ThemeListSchema = z.record(
	z.string(),
	z.object({ name: z.string().min(1), subject: z.string().min(1) }),
);
export type ThemeList = z.infer<typeof ThemeListSchema>;

/** What a puzzle is asked to be about, from `--theme`, `--subject` and `--date`. */
export interface Commission {
	/** What all four groups relate to, for the architect and the judge. */
	subject: string;
	/** Stamped on the puzzle and shown to players before they start; null for a one-off subject, which nobody sees. */
	theme: { id: string; name: string } | null;
	/** The day the puzzle is the daily one; null for a puzzle without a day of its own. */
	date: string | null;
}

export interface CommissionFlags {
	theme?: string | undefined;
	subject?: string | undefined;
	date?: string | undefined;
	/** Puzzles in the batch: a date belongs to one. */
	count: number;
}

export function loadThemes(path: string): ThemeList {
	try {
		return ThemeListSchema.parse(JSON.parse(readFileSync(path, "utf8")));
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new ConfigError(
			`Could not read the theme list at ${path}: ${message}`,
		);
	}
}

/** Today in this machine's calendar, written `2026-12-25`. */
export function localDate(now: Date): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Pure: checks the flags against the theme list. Null for an ordinary puzzle about anything. */
export function resolveCommission(
	flags: CommissionFlags,
	themes: ThemeList,
	today: string,
): Commission | null {
	const subject = flags.subject?.trim();
	if (subject === "") {
		throw new ConfigError("--subject expects some text.");
	}
	const theme = flags.theme === undefined ? undefined : themes[flags.theme];
	if (flags.theme !== undefined && !theme) {
		throw new ConfigError(
			`--theme must be one of ${Object.keys(themes).join(", ")}, got "${flags.theme}". For a one-off subject without a theme use --subject.`,
		);
	}
	if (flags.date !== undefined) {
		if (!z.iso.date().safeParse(flags.date).success) {
			throw new ConfigError(
				`--date expects a calendar day such as 2026-12-25, got "${flags.date}".`,
			);
		}
		if (!theme) {
			throw new ConfigError(
				"--date needs --theme: only a themed puzzle has a day of its own.",
			);
		}
		if (flags.count !== 1) {
			throw new ConfigError(
				`--date is the day of one puzzle: it cannot be combined with --count ${flags.count}.`,
			);
		}
		if (flags.date < today) {
			throw new ConfigError(`--date ${flags.date} is already over.`);
		}
	}
	if (!theme) {
		return subject === undefined ? null : { subject, theme: null, date: null };
	}
	return {
		subject:
			subject === undefined
				? theme.subject
				: `${theme.subject}\nWithin it, this puzzle is specifically about: ${subject}`,
		theme: { id: flags.theme as string, name: theme.name },
		date: flags.date ?? null,
	};
}

/** Stops a run whose day is taken before it pays for a model call; `pnpm validate:puzzles` would reject the result. */
export function assertDateIsFree(
	{ date }: Commission,
	published: readonly Puzzle[],
): void {
	const taken = published.find(
		(puzzle) => date !== null && puzzle.date === date,
	);
	if (taken) {
		throw new ConfigError(
			`${date} is already the day of puzzle #${taken.id} (${taken.theme}).`,
		);
	}
}
