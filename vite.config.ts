import { readFileSync } from "node:fs";
import { join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { chunkOf, pageScriptInMainFile } from "./scripts/chunks.ts";
import { PUZZLES_DIR, puzzleFileNames } from "./scripts/puzzle-files.ts";
import { puzzleFiles } from "./scripts/puzzle-plugin.ts";
import { type Audience, isKids, playablePuzzles } from "./src/data/schema.ts";

/** What decides a puzzle's page; `pnpm validate:puzzles` checks the rest. */
interface PuzzleFile {
	id: number;
	audience?: Audience;
}

// The calendars show their puzzles only in the browser, which knows the date, so no built page links to them all.
const puzzlePages = playablePuzzles(
	puzzleFileNames().map(
		(name): PuzzleFile =>
			JSON.parse(readFileSync(join(PUZZLES_DIR, name), "utf8")),
	),
).map((puzzle) => ({
	path: `/${isKids(puzzle) ? "ninos" : "rompecabezas"}/${puzzle.id}`,
}));

// The site is served from GitHub Pages under https://ernestor.github.io/conexiones/.
// TanStack Start derives the router basepath from Vite's `base`, so one setting
// drives asset URLs, route matching and prerendered file paths.
export default defineConfig({
	base: "/conexiones/",
	server: { port: 3000 },
	// Fonts and months of puzzles stay files, also the small ones: Vite would put
	// them into the stylesheet and the main script, which every page loads.
	build: {
		assetsInlineLimit: (filePath) =>
			/\.(woff2|json)$/.test(filePath) ? false : undefined,
	},
	resolve: { tsconfigPaths: true },
	environments: {
		client: {
			build: {
				rolldownOptions: {
					output: { codeSplitting: { groups: [{ name: chunkOf }] } },
				},
			},
		},
	},
	plugins: [
		puzzleFiles(),
		pageScriptInMainFile(),
		tailwindcss(),
		tanstackStart({
			// The routes stay in the main file. Files of their own save a page nothing, and an update neither: a change in any of them changes them all. And the router reloads a page whose file does not come, which in Safari's engine undoes the player's next step.
			router: { codeSplittingOptions: { defaultBehavior: [] } },
			// No built page links to the one about privacy either: the menu is closed.
			pages: [...puzzlePages, { path: "/privacidad" }],
			prerender: {
				enabled: true,
				crawlLinks: true,
				autoSubfolderIndex: true,
				failOnError: true,
			},
			// SPA shell: the root document rendered with no route content, which the
			// router fills in at any URL. `scripts/build-offline.ts` renames it to
			// 404.html: GitHub Pages serves it for unknown paths, and the service
			// worker for every page but the daily puzzle's.
			spa: {
				enabled: true,
				prerender: { outputPath: "/_shell" },
			},
		}),
		// react's vite plugin must come after start's vite plugin
		viteReact(),
	],
});
