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
	/**
	 * `light` is the deep one: the icon in light mode and, in both modes, the
	 * archive row's tint. Dark mode, where thin strokes get lost, draws the icon
	 * in the pale `dark` on a small disc of `light`. Both are `#rrggbb`;
	 * `src/components/contrast.test.ts` holds every theme to 3:1.
	 */
	color: { light: string; dark: string };
	/** Ties a thin gift ribbon around two corners of the archive row. */
	ribbon?: boolean;
}

export type ThemeId = keyof typeof themes;

export const THEMES: Readonly<Record<ThemeId, Theme>> = themes;

export const THEME_IDS = Object.keys(themes) as [ThemeId, ...ThemeId[]];
