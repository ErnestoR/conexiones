import {
	DIFFICULTY_EMOJI,
	type Difficulty,
	type Puzzle,
	TIER_NAMES,
} from "~/data/schema";

export const SITE_URL = "https://ernestor.github.io/conexiones/";

export function emojiGrid(rows: readonly (readonly Difficulty[])[]): string {
	return rows
		.map((row) =>
			row.map((difficulty) => DIFFICULTY_EMOJI[difficulty]).join(""),
		)
		.join("\n");
}

/** `Conexiones #id`, with `· Pictogramas` on a pictogram puzzle, the tier, one emoji row per guess, the site URL. */
export function shareText(
	puzzle: Pick<Puzzle, "id" | "difficulty" | "tiles">,
	rows: readonly (readonly Difficulty[])[],
): string {
	const header =
		puzzle.tiles === "pictogram"
			? `Conexiones #${puzzle.id} · Pictogramas`
			: `Conexiones #${puzzle.id}`;
	return `${header}\nDificultad: ${TIER_NAMES[puzzle.difficulty]}\n${emojiGrid(rows)}\n${SITE_URL}`;
}

export type ShareResult = "shared" | "copied" | "failed";

/** Web Share API when available, clipboard otherwise. */
export async function share(text: string): Promise<ShareResult> {
	if (typeof navigator === "undefined") return "failed";
	if (navigator.share) {
		try {
			await navigator.share({ text });
			return "shared";
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError")
				return "failed";
		}
	}
	try {
		await navigator.clipboard.writeText(text);
		return "copied";
	} catch {
		return "failed";
	}
}
