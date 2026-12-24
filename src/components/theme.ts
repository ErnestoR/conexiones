import type { CSSProperties } from "react";
import { THEMES, type ThemeId } from "~/data/themes";

/** The theme's two colors as the CSS variables the `themed` utility picks from. */
export function themeColors(theme: ThemeId): CSSProperties {
	const { light, dark } = THEMES[theme].color;
	return { "--theme-light": light, "--theme-dark": dark } as CSSProperties;
}

/** Archive row classes of a themed puzzle; the row also needs `themeColors`. */
export function themedRow(theme: ThemeId): string {
	return `themed themed-row ${THEMES[theme].ribbon ? "gift-ribbon" : ""}`;
}

/** Accessible name and tooltip of the theme's icon. */
export function themeLabel(theme: ThemeId): string {
	return `Tema: ${THEMES[theme].name}`;
}
