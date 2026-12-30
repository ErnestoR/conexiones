import { monthLinks } from "./data/months";
import { monthFile, type PuzzleCard } from "./data/schema";
import { monthOf } from "./game/calendar";

/** The pictogram font files written by `scripts/build-pictogram-font.ts`, `noto-emoji-<month>-<slice>.woff2`. */
const fonts = Object.entries(
	import.meta.glob<string>("./assets/pictograms/*.woff2", {
		eager: true,
		query: "?url",
		import: "default",
	}),
).map(([path, href]) => ({
	href,
	month: monthOf(path.replace(/^.*noto-emoji-/, "")),
}));

/**
 * The head links of a puzzle's page: what is in the puzzle and, on a pictogram
 * puzzle, the font start downloading with the page, not after a script or the
 * stylesheet asks for them. The font files of later months have none of its pictures.
 */
export function headLinks(puzzle: PuzzleCard | undefined) {
	if (!puzzle) return [];
	const { tiles, date } = puzzle;
	return [
		...monthLinks(monthFile(puzzle)),
		...(tiles === "pictogram" ? fonts : [])
			.filter(({ month }) => month <= monthOf(date))
			.map(({ href }) => ({
				rel: "preload",
				as: "font",
				type: "font/woff2",
				href,
				crossOrigin: "anonymous" as const,
			})),
	];
}
