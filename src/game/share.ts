import {
	DIFFICULTY_EMOJI,
	type Difficulty,
	isKids,
	type Puzzle,
	TIER_NAMES,
} from "~/data/schema";
import { dayName } from "./calendar";
import { tipsUsed } from "./tips";

export const SITE_URL = "https://ernestor.github.io/conexiones/";

export function emojiGrid(rows: readonly (readonly Difficulty[])[]): string {
	return rows
		.map((row) =>
			row.map((difficulty) => DIFFICULTY_EMOJI[difficulty]).join(""),
		)
		.join("\n");
}

/**
 * `Conexiones #id`, with `· Pictogramas` on a pictogram puzzle, the tier, how
 * many tips were used, if any, one emoji row per guess, the site URL. A kids
 * puzzle is named by its day, without a tier, and has the URL of its section.
 */
export function shareText(
	puzzle: Pick<Puzzle, "id" | "audience" | "date" | "difficulty" | "tiles">,
	rows: readonly (readonly Difficulty[])[],
	tips: number,
): string {
	const kids = isKids(puzzle);
	const header = kids
		? [`Conexiones para niños · ${dayName(puzzle.date)}`]
		: [
				puzzle.tiles === "pictogram"
					? `Conexiones #${puzzle.id} · Pictogramas`
					: `Conexiones #${puzzle.id}`,
				`Dificultad: ${TIER_NAMES[puzzle.difficulty]}`,
			];
	return [
		...header,
		...(tips > 0 ? [tipsUsed(tips)] : []),
		emojiGrid(rows),
		kids ? `${SITE_URL}ninos` : SITE_URL,
	].join("\n");
}

/** `closed`: the player closed the share window without choosing anything. */
export type ShareResult = "shared" | "closed" | "copied" | "failed";

/** Web Share API when available, clipboard otherwise. */
export async function share(text: string): Promise<ShareResult> {
	if (typeof navigator === "undefined") return "failed";
	if (navigator.share) {
		try {
			await navigator.share({ text });
			return "shared";
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError")
				return "closed";
		}
	}
	try {
		await navigator.clipboard.writeText(text);
		return "copied";
	} catch {
		return "failed";
	}
}
