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

/** The numbers of the real puzzles in a folder, the ones the daily schedule covers; placeholders have no days. */
export function realPuzzleIds(dir: string = PUZZLES_DIR): number[] {
	return puzzleFileNames(dir).flatMap((name) => {
		const id = idFromFilename(name);
		return id === null || isPlaceholderId(id) ? [] : [id];
	});
}
