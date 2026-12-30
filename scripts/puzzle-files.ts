import { readdirSync } from "node:fs";
import { join } from "node:path";

export const PUZZLES_DIR = join(import.meta.dirname, "..", "puzzles");

/** What the app reads instead: `scripts/puzzle-plugin.ts` writes it. Gitignored. */
export const DATA_DIR = join(
	import.meta.dirname,
	"..",
	"src",
	"assets",
	"puzzles",
);

/** The puzzle files of a folder by name. */
export function puzzleFileNames(dir: string = PUZZLES_DIR): string[] {
	return readdirSync(dir)
		.filter((name) => name.endsWith(".json"))
		.sort();
}
