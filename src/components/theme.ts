import type { CSSProperties } from "react";
import { THEMES, type ThemeId } from "~/data/themes";

export type Mode = "light" | "dark";
export type RowState = "rest" | "hover";

/** How much of the theme's color tints its archive row, in percent: faint, so every mark and text reads on it. */
const WASH: Record<Mode, Record<RowState, number>> = {
	light: { rest: 6, hover: 12 },
	dark: { rest: 10, hover: 18 },
};

/** The tint of a themed archive row, as `#rrggbbaa` over the page's background. */
export function rowWash(theme: ThemeId, mode: Mode, state: RowState): string {
	const alpha = Math.round((WASH[mode][state] / 100) * 255);
	return `${THEMES[theme].color.light}${alpha.toString(16).padStart(2, "0")}`;
}

/** The theme's two colors as the CSS variables its icon and ribbon are painted with. */
export function themeColors(theme: ThemeId): CSSProperties {
	const { light, dark } = THEMES[theme].color;
	return { "--theme-light": light, "--theme-dark": dark } as CSSProperties;
}

/** Hover of an archive row without a theme. */
export const PLAIN_ROW = "hover:bg-stone-100 dark:hover:bg-stone-800";

interface Look {
	className: string;
	style?: CSSProperties;
}

/** The tint of what belongs to a theme, an archive row or a calendar day, or the plain look without one. */
export function themeTint(theme: ThemeId | undefined): Look {
	if (!theme) return { className: PLAIN_ROW };
	return {
		className:
			"bg-(--row-light) hover:bg-(--row-light-hover) dark:bg-(--row-dark) dark:hover:bg-(--row-dark-hover)",
		style: {
			...themeColors(theme),
			"--row-light": rowWash(theme, "light", "rest"),
			"--row-light-hover": rowWash(theme, "light", "hover"),
			"--row-dark": rowWash(theme, "dark", "rest"),
			"--row-dark-hover": rowWash(theme, "dark", "hover"),
		} as CSSProperties,
	};
}

/** Background of a puzzle's archive row: its theme's tint, and the ribbon if it has one. */
export function archiveRow(theme: ThemeId | undefined): Look {
	const { className, ...look } = themeTint(theme);
	const ribbon = theme && THEMES[theme].ribbon ? " gift-ribbon" : "";
	return { className: className + ribbon, ...look };
}

/** The tint around today's title and rows in the archive. */
export const TODAY_TINT = "bg-amber-100 dark:bg-[#42310e]";

/** Under the rows of an archive's day: the page's background, also in today's block, so that a row and its theme's tint look the same on every day. */
export const DAY_ROWS = "bg-stone-50 dark:bg-stone-900";

/** The title of an archive's day. */
export const DAY_TITLE = "text-stone-600 dark:text-stone-400";

/** Accessible name and tooltip of the theme's icon. */
export function themeLabel(theme: ThemeId): string {
	return `Tema: ${THEMES[theme].name}`;
}
