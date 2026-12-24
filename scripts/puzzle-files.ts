import { readdirSync } from "node:fs";
import { join } from "node:path";
import { ROTATION_FILE } from "../src/data/rotation.ts";
import { idFromFilename, isPlaceholderId } from "../src/data/schema.ts";

export const PUZZLES_DIR = join(import.meta.dirname, "..", "puzzles");

/** The puzzle files of a folder by name. The daily schedule lives there too but is not a puzzle. */
export function puzzleFileNames(dir: string = PUZZLES_DIR): string[] {
	return readdirSync(dir)
		.filter((name) => name.endsWith(".json") && name !== ROTATION_FILE)
		.sort();
}

export interface RealPuzzles {
	/** Without a theme: the ones the rotation covers. */
	ordinary: number[];
	/** With a theme: never in the rotation, and nobody's daily puzzle without a date. */
	themed: { id: number; date?: string }[];
}

/**
 * Sorts puzzle files by what decides their days. Placeholders have none. A
 * `theme` counts whatever its value, so a broken file never enters the
 * rotation by mistake; `validatePuzzleFiles` is what reports it.
 */
export function realPuzzles(
	files: readonly { file: string; data: unknown }[],
): RealPuzzles {
	const puzzles: RealPuzzles = { ordinary: [], themed: [] };
	for (const { file, data } of files) {
		const id = idFromFilename(file);
		if (id === null || isPlaceholderId(id)) continue;
		const { theme, date } = Object(data) as { theme?: unknown; date?: unknown };
		if (theme === undefined) puzzles.ordinary.push(id);
		else puzzles.themed.push(typeof date === "string" ? { id, date } : { id });
	}
	return puzzles;
}
