import {
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { Plugin } from "vite";
import { playerSchema, validatePuzzleFile } from "../src/data/puzzleFile.ts";
import {
	cardOf,
	monthFile,
	type Puzzle,
	playablePuzzles,
} from "../src/data/schema.ts";
import { DATA_DIR, PUZZLES_DIR, puzzleFileNames } from "./puzzle-files.ts";

/** The puzzles of a folder that players get, without the editor's notes. Throws at a broken one. */
export function readPuzzles(dir: string = PUZZLES_DIR): readonly Puzzle[] {
	return playablePuzzles(
		puzzleFileNames(dir).map((file) => {
			const stop = (why: string): never => {
				throw new Error(`puzzles/${file}: ${why}`);
			};
			let raw: unknown;
			try {
				raw = JSON.parse(readFileSync(join(dir, file), "utf8"));
			} catch (error) {
				stop(String(error));
			}
			const issues = validatePuzzleFile(file, raw);
			if (issues.length > 0)
				stop(issues.map(({ message }) => message).join("; "));
			return playerSchema.parse(raw);
		}),
	);
}

/** What the app gets, by file name: the index, which is part of it, and what is in the puzzles, by month and section, which it asks for when a page needs it. */
export function puzzleData(
	puzzles: readonly Puzzle[],
): Map<string, readonly object[]> {
	const files = new Map<string, object[]>([["index", puzzles.map(cardOf)]]);
	for (const puzzle of puzzles) {
		const file = monthFile(puzzle);
		files.set(file, [...(files.get(file) ?? []), puzzle]);
	}
	return files;
}

function writeData(): void {
	const files = new Map(
		[...puzzleData(readPuzzles())].map(([name, content]) => [
			`${name}.json`,
			JSON.stringify(content),
		]),
	);
	mkdirSync(DATA_DIR, { recursive: true });
	const old = readdirSync(DATA_DIR);
	for (const name of old)
		if (!files.has(name)) rmSync(join(DATA_DIR, name), { recursive: true });
	for (const [name, text] of files) {
		const path = join(DATA_DIR, name);
		// Written only when it changes: the dev server watches it.
		if (!old.includes(name) || readFileSync(path, "utf8") !== text)
			writeFileSync(path, text);
	}
}

/**
 * Checks every puzzle file and writes what the app gets of them, which trusts
 * it. A broken file stops the build and `pnpm dev`; `pnpm validate:puzzles`
 * also checks the files against each other.
 */
export function puzzleFiles(): Plugin {
	return {
		name: "conexiones:puzzle-files",
		buildStart: writeData,
		configureServer({ watcher, config }) {
			watcher.on("all", (_, path) => {
				if (dirname(path) !== PUZZLES_DIR) return;
				try {
					writeData();
				} catch (error) {
					// Half edited: the page keeps the puzzle as it was.
					config.logger.error(String(error));
				}
			});
		},
	};
}
