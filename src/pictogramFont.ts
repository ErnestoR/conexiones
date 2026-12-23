/**
 * URLs of the pictogram font files written by `scripts/build-pictogram-font.ts`,
 * preloaded on pictogram puzzle pages so the glyphs arrive with the page
 * instead of after the stylesheet asks for them.
 */
const files = import.meta.glob("./assets/pictograms/*.woff2", {
	eager: true,
	query: "?url",
	import: "default",
});

export const pictogramFontUrls: readonly string[] = Object.values(files).filter(
	(url): url is string => typeof url === "string",
);
