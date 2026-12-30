import type { Difficulty } from "~/data/schema";

/** Tailwind classes for each difficulty color. Readable in light and dark mode. */
export const DIFFICULTY_CLASSES: Record<Difficulty, string> = {
	yellow: "bg-amber-300 text-stone-900 forced-color-adjust-none",
	green: "bg-lime-400 text-stone-900 forced-color-adjust-none",
	blue: "bg-sky-300 text-stone-900 forced-color-adjust-none",
	purple: "bg-fuchsia-300 text-stone-900 forced-color-adjust-none",
};

/** The color of the ring around whatever has the keyboard's focus: the groups' blue in light mode, deep enough for a light page, and their purple in dark mode. For the whole page; `styles.css` draws it. */
export const FOCUS_CLASS =
	"[--focus:var(--color-sky-700)] dark:[--focus:var(--color-fuchsia-300)]";
