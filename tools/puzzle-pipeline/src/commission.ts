import { ConfigError } from "./config.js";
import type { Theme } from "./game.js";

/** What the pipeline needs of the app's theme list (`src/data/themes.json`); a theme's look stays with the app. */
export type ThemeList = Readonly<
	Record<string, Pick<Theme, "name" | "subject">>
>;

/** What a puzzle is asked to be about, from `--theme` and `--subject`. */
export interface Commission {
	/** What all four groups relate to, for the architect and the judge. */
	subject: string;
	/** Stamped on the puzzle and shown to players before they start; null for a one-off subject, which nobody sees. */
	theme: { id: string; name: string } | null;
}

export interface CommissionFlags {
	theme?: string | undefined;
	subject?: string | undefined;
}

/** Pure: checks the flags against the theme list. Null for an ordinary puzzle about anything. */
export function resolveCommission(
	flags: CommissionFlags,
	themes: ThemeList,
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
	if (!theme) {
		return subject === undefined ? null : { subject, theme: null };
	}
	return {
		subject:
			subject === undefined
				? theme.subject
				: `${theme.subject}\nWithin it, this puzzle is specifically about: ${subject}`,
		theme: { id: flags.theme as string, name: theme.name },
	};
}
