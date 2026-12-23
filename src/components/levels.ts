import type { Difficulty } from "~/data/schema";

/** Tailwind classes for each difficulty color. Readable in light and dark mode. */
export const DIFFICULTY_CLASSES: Record<Difficulty, string> = {
	yellow: "bg-amber-300 text-stone-900",
	green: "bg-lime-400 text-stone-900",
	blue: "bg-sky-300 text-stone-900",
	purple: "bg-fuchsia-300 text-stone-900",
};
