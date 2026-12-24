import themes from "./themes.json" with { type: "json" };

/**
 * The themes an event puzzle can have, one entry of `themes.json` each. The
 * puzzle generator reads the same file. After adding an entry, run
 * `pnpm build:theme-icons` to cut its icon out of Noto Emoji.
 */
export interface Theme {
	/** Spanish name, shown next to the icon and told to the blind solver. */
	name: string;
	/** What the generator asks for: all four groups are about it. */
	subject: string;
	/** The emoji whose Noto Emoji outline marks the theme. */
	icon: string;
	/** The icon's color, which also tints the archive row, on light and dark backgrounds. */
	color: { light: string; dark: string };
	/** Ties a thin gift ribbon around two corners of the archive row. */
	ribbon?: boolean;
}

export type ThemeId = keyof typeof themes;

export const THEMES: Readonly<Record<ThemeId, Theme>> = themes;

export const THEME_IDS = Object.keys(themes) as [ThemeId, ...ThemeId[]];
