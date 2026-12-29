import type { Difficulty } from "~/data/schema";

/** Tailwind classes for each difficulty color. Readable in light and dark mode. */
export const DIFFICULTY_CLASSES: Record<Difficulty, string> = {
	yellow: "bg-amber-300 text-stone-900 forced-color-adjust-none",
	green: "bg-lime-400 text-stone-900 forced-color-adjust-none",
	blue: "bg-sky-300 text-stone-900 forced-color-adjust-none",
	purple: "bg-fuchsia-300 text-stone-900 forced-color-adjust-none",
};
