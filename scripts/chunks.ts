import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { monthOf } from "../src/game/calendar.ts";

/**
 * The file of its own that a module goes into, by name, or null to leave it
 * where Vite puts it. A file's name has its hash in it, so an update downloads
 * only the files that changed: the libraries stay on the device when the
 * game's code changes, and the other months when a puzzle does.
 */
export function chunkOf(id: string): string | null {
	if (/\/puzzles\/[^/]+\.json$/.test(id)) {
		const { date } = JSON.parse(readFileSync(id, "utf8"));
		return `puzzles-${monthOf(date)}`;
	}
	const [, library] = /.*\/node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(id) ?? [];
	// TanStack Start imports the app's router: with it, the libraries' file would change whenever the app does.
	if (library && !/^@tanstack\/(react-)?start\b/.test(library)) return "vendor";
	return null;
}

const PAGE_SCRIPT = "/src/offline/page.ts";

/**
 * Stops the build when `src/offline/page.ts` is not in the main file. That file
 * names all the others, so its own name changes when any of them does, and by it
 * a page finds out that it is old. In any other file it could miss an update.
 */
export function pageScriptInMainFile(): Plugin {
	return {
		name: "conexiones:main-file",
		applyToEnvironment: ({ name }) => name === "client",
		generateBundle(_, bundle) {
			const chunk = Object.values(bundle).find(
				(file) =>
					file.type === "chunk" &&
					file.moduleIds.some((id) => id.endsWith(PAGE_SCRIPT)),
			);
			if (chunk?.type !== "chunk" || !chunk.isEntry)
				this.error(
					`${PAGE_SCRIPT} is in ${chunk?.fileName ?? "no file"}, and has to be in the main one: a page tells by its name whether there is an update (docs/adr/0009). Check \`chunkOf\` in scripts/chunks.ts.`,
				);
		},
	};
}
