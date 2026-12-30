import { APPEARANCE_KEY, loadAppearance, saveAppearance } from "~/game/storage";
import { onReturn, setting } from "./setting";

/** Light, dark or as the device: what the player chose, for the whole page. */
export const appearance = setting(loadAppearance, saveAppearance);

/**
 * Gives the page its colors, and the browser's own parts: `data-mode` is what
 * `dark:` goes by (`styles.css`). It also runs as text, before there is any
 * module, so it can use nothing from outside itself.
 */
function paint(chosen: unknown): void {
	const dark =
		chosen === "dark" ||
		(chosen !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
	const root = document.documentElement;
	root.dataset.mode = root.style.colorScheme = dark ? "dark" : "light";
	let bar = document.querySelector<HTMLMetaElement>("meta[name=theme-color]");
	if (!bar) {
		bar = document.createElement("meta");
		bar.name = "theme-color";
		document.head.append(bar);
	}
	bar.content = dark ? "#1c1917" : "#fafaf9";
}

/** For the top of every built page: the right colors before anything is drawn, so that no page flashes the others. */
export const PAINT_FIRST = `{let chosen;try{chosen=JSON.parse(localStorage.getItem("${APPEARANCE_KEY}"))}catch{}(${paint})(chosen)}`;

/** For a document that React has drawn from nothing, after an error: what `PAINT_FIRST` set went away with the first one. */
export const repaint = () => paint(appearance.get());

/** Keeps the page in the right colors while it is open: the player, another tab or the device can change them. Call it once, in the browser. */
export function keepPainted(): void {
	repaint();
	appearance.subscribe(repaint);
	matchMedia("(prefers-color-scheme: dark)").addEventListener(
		"change",
		repaint,
	);
	onReturn(repaint);
}
