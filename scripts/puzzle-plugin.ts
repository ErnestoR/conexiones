import { basename } from "node:path";
import type { Plugin } from "vite";
import { playerSchema, validatePuzzleFile } from "../src/data/puzzleFile.ts";

/**
 * Checks every puzzle file on its way into the app, which trusts what it gets,
 * and leaves out the editor's notes. A broken file stops the build, `pnpm dev`
 * and the tests that read it; `pnpm validate:puzzles` also checks the files
 * against each other.
 */
export function puzzleFiles(): Plugin {
	return {
		name: "conexiones:puzzle-files",
		// Before Vite turns the JSON into a module.
		enforce: "pre",
		transform: {
			filter: { id: /\/puzzles\/[^/]+\.json$/ },
			handler(code, id) {
				const file = basename(id);
				const raw: unknown = JSON.parse(code);
				const issues = validatePuzzleFile(file, raw);
				if (issues.length > 0)
					this.error(
						`puzzles/${file}: ${issues.map(({ message }) => message).join("; ")}`,
					);
				return { code: JSON.stringify(playerSchema.parse(raw)), map: null };
			},
		},
	};
}
