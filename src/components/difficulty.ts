import {
	type DifficultyTier,
	type PuzzleType,
	TIER_NAMES,
} from "~/data/schema";

/** Bars lit on the three-bar meter, one per tier step. */
export const TIER_BARS: Record<DifficultyTier, number> = {
	easy: 1,
	medium: 2,
	hard: 3,
};

/** Heights of the three bars, shortest first; `TIER_BARS` lights them from the left. */
export const BAR_HEIGHTS = ["h-[6px]", "h-[9px]", "h-[12px]"] as const;

/**
 * Lit-bar color per tier: a traffic light, in saturated shades that stay
 * apart from the pastel group bars (`DIFFICULTY_CLASSES` in `levels.ts`). The
 * light yellow is not Tailwind's: 600 is too pale to see and 700 is brown.
 */
export const TIER_CLASSES: Record<DifficultyTier, string> = {
	easy: "bg-emerald-700 dark:bg-emerald-400",
	medium: "bg-[#a37500] dark:bg-yellow-400",
	hard: "bg-red-600 dark:bg-red-400",
};

/** An unlit bar is hollow, so the lit ones can be counted without telling colors apart. */
export const UNLIT_CLASS = "border border-stone-500";

/** Accessible name, tooltip and printed name of the icon a pictogram puzzle shows instead of the meter. */
export const PICTOGRAM_NAME = "Pictogramas";

/** Icon color: outside the meter's traffic light, a darker or lighter shade than the pastel group bars. */
export const PICTOGRAM_CLASS = "text-fuchsia-600 dark:text-fuchsia-400";

/** Accessible name and tooltip of the meter. */
export function tierLabel(tier: DifficultyTier): string {
	return `Dificultad: ${TIER_NAMES[tier]}`;
}

/** A type's name where it stands alone: `Fácil`, `Media`, `Difícil`, `Pictogramas`. */
export function typeName(type: PuzzleType): string {
	if (type === "pictogram") return PICTOGRAM_NAME;
	const name = TIER_NAMES[type];
	return name.charAt(0).toLocaleUpperCase("es") + name.slice(1);
}
