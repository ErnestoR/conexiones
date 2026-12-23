import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The site is served from GitHub Pages under https://ernestor.github.io/conexiones/.
// TanStack Start derives the router basepath from Vite's `base`, so one setting
// drives asset URLs, route matching and prerendered file paths.
export default defineConfig({
	base: "/conexiones/",
	server: { port: 3000 },
	// Fonts stay files: small woff2 subsets would otherwise be inlined into the
	// stylesheet, which every page loads, and the puzzle pages preload them by URL.
	build: {
		assetsInlineLimit: (filePath) =>
			filePath.endsWith(".woff2") ? false : undefined,
	},
	resolve: { tsconfigPaths: true },
	plugins: [
		tailwindcss(),
		tanstackStart({
			prerender: {
				enabled: true,
				crawlLinks: true,
				autoSubfolderIndex: true,
				failOnError: true,
			},
			// SPA shell: the root document rendered with no route content. The daily
			// route (`/`) is client-only anyway, so the shell doubles as index.html, and
			// `pnpm build` copies it to 404.html, which GitHub Pages serves for unknown
			// paths. That makes deep links like /rompecabezas/7 work as client routes.
			spa: {
				enabled: true,
				prerender: { outputPath: "/index" },
			},
		}),
		// react's vite plugin must come after start's vite plugin
		viteReact(),
	],
});
