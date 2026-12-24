import themes from "./themes.json" with { type: "json" };

/**
 * The themes a puzzle can have, one entry of `themes.json` each. The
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
	/**
	 * `light` is the deep one: the icon in light mode and, in both modes, the
	 * archive row's tint. Dark mode, where thin strokes get lost, draws the icon
	 * in the pale `dark` on a small disc of `light`. Both are `#rrggbb`;
	 * `src/components/contrast.test.ts` holds every theme to 3:1.
	 */
	color: { light: string; dark: string };
	/** The days of every year, `12-25`, that are kept for this theme: no other puzzle is given one, and the calendar marks them. */
	days: readonly string[];
	/** Ties a thin gift ribbon around two corners of the archive row. */
	ribbon?: boolean;
}

export type ThemeId = keyof typeof themes;

export const THEMES: Readonly<Record<ThemeId, Theme>> = themes;

export const THEME_IDS = Object.keys(themes) as [ThemeId, ...ThemeId[]];

/** The theme that a date, `2026-12-25`, is kept for. */
export function themeOfDay(date: string): ThemeId | undefined {
	return THEME_IDS.find((id) => THEMES[id].days.includes(date.slice(5)));
}
