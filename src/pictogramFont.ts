import type { TileKind } from "./data/schema";

/** The pictogram font files written by `scripts/build-pictogram-font.ts`. */
const files = import.meta.glob("./assets/pictograms/*.woff2", {
	eager: true,
	query: "?url",
	import: "default",
});

const urls = Object.values(files).filter(
	(url): url is string => typeof url === "string",
);

/**
 * The head links of a puzzle's page: on a pictogram puzzle, the font starts
 * downloading with the page, not after the stylesheet asks for it.
 */
export function puzzleLinks(tiles: TileKind | undefined) {
	if (tiles !== "pictogram") return [];
	return urls.map((href) => ({
		rel: "preload",
		as: "font",
		type: "font/woff2",
		href,
		crossOrigin: "anonymous" as const,
	}));
}
