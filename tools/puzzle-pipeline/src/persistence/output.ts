import { rm } from "node:fs/promises";
import path from "node:path";
import { REPO_ROOT } from "../config.js";
import type { PuzzleGenerationMeta } from "../pipeline/types.js";
import type { Puzzle } from "../schema/puzzle.js";
import { listMetaFiles, writePuzzleMeta } from "./metadata.js";
import { listPuzzleIds, nextPuzzleId, writePuzzleFile } from "./puzzles.js";

/** Where a batch writes: the published folders, or a staging copy of them. */
export interface OutputDirs {
	puzzlesDir: string;
	generationDir: string;
}

/** One past the highest id that has a puzzle or a meta file, so neither is ever reused. */
export async function nextFreeId(dirs: OutputDirs): Promise<number> {
	const metaFiles = await listMetaFiles(dirs.generationDir);
	return nextPuzzleId([
		...(await listPuzzleIds(dirs.puzzlesDir)),
		...metaFiles.map((file) => file.id),
	]);
}

/** A file's path from the repo root, for what is saved: `generation/` is public, and a full path has the user's name in it. */
export function repoPath(filePath: string): string {
	return path.relative(REPO_ROOT, filePath);
}

export interface SavedPuzzle {
	puzzle: Puzzle;
	meta: PuzzleGenerationMeta;
	puzzlePath: string;
	metaPath: string;
}

function isTaken(error: unknown): boolean {
	return (error as NodeJS.ErrnoException).code === "EEXIST";
}

/**
 * Saves an accepted puzzle and its metadata under `puzzle.id`, or under the
 * next free id when a file with that number appeared during the run. Existing
 * files are never touched.
 */
export async function saveAcceptedPuzzle(
	dirs: OutputDirs,
	accepted: { puzzle: Puzzle; meta: PuzzleGenerationMeta },
): Promise<SavedPuzzle> {
	let id = accepted.puzzle.id;
	for (;;) {
		const puzzle = { ...accepted.puzzle, id };
		const meta = { ...accepted.meta, id };
		let puzzlePath: string | null = null;
		try {
			puzzlePath = await writePuzzleFile(dirs.puzzlesDir, puzzle);
			const metaPath = await writePuzzleMeta(dirs.generationDir, meta);
			return { puzzle, meta, puzzlePath, metaPath };
		} catch (error) {
			if (!isTaken(error)) {
				throw error;
			}
			if (puzzlePath !== null) {
				// Ours, created a moment ago: only the meta file was taken.
				await rm(puzzlePath);
			}
			id = await nextFreeId(dirs);
		}
	}
}
