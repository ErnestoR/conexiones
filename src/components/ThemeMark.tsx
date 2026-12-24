import icons from "~/data/theme-icons.json" with { type: "json" };
import { THEMES, type ThemeId } from "~/data/themes";
import { themeColors, themeLabel } from "./theme";

interface ThemeMarkProps {
	theme: ThemeId;
	/** Print the theme's name next to the icon. */
	showLabel?: boolean;
}

/**
 * What marks an event puzzle: its theme's icon in the theme's color, on a small
 * disc in dark mode, as Noto Emoji draws it (SIL OFL 1.1,
 * licenses/noto-emoji-OFL-1.1.txt), inlined so that no page loads the font for
 * it. One `img` for assistive tech, named `Tema: <name>`, which is also the
 * hover tooltip.
 */
export function ThemeMark({ theme, showLabel = false }: ThemeMarkProps) {
	const { viewBox, path } = icons[theme];
	const label = themeLabel(theme);
	return (
		<span
			aria-label={label}
			className="inline-flex shrink-0 items-center gap-1.5 dark:gap-2"
			data-theme={theme}
			role="img"
			style={themeColors(theme)}
			title={label}
		>
			<svg
				aria-hidden="true"
				className="icon-bold size-[18px] text-(--theme-light) dark:-mx-0.5 dark:-my-px dark:size-[26px] dark:rounded-full dark:bg-(--theme-light) dark:p-1 dark:text-(--theme-dark)"
				fill="currentColor"
				viewBox={viewBox}
			>
				<path d={path} transform="scale(1 -1)" />
			</svg>
			{showLabel ? (
				<span className="text-xs text-stone-600 dark:text-stone-400">
					{THEMES[theme].name}
				</span>
			) : null}
		</span>
	);
}
