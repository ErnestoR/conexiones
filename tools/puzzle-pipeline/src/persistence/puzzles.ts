import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ArchitectContext } from "../generation/architect.js";
import { type Puzzle, PuzzleSchema } from "../schema/puzzle.js";
import { normalizeEntry } from "../validation/normalize.js";

/** Ids 900-999 are the app's development placeholders: never read as published, never generated. */
export const PLACEHOLDER_ID_MIN = 900;
export const PLACEHOLDER_ID_MAX = 999;

const PUZZLE_FILE = /^(\d{3,})\.json$/;

export function isPlaceholderId(id: number): boolean {
	return id >= PLACEHOLDER_ID_MIN && id <= PLACEHOLDER_ID_MAX;
}

export function formatPuzzleId(id: number): string {
	return String(id).padStart(3, "0");
}

export function puzzleFileName(id: number): string {
	return `${formatPuzzleId(id)}.json`;
}

/** Published ids, read from file names, excluding the reserved range. */
export async function listPuzzleIds(puzzlesDir: string): Promise<number[]> {
	let entries: string[];
	try {
		entries = await readdir(puzzlesDir);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") {
			return [];
		}
		throw error;
	}
	const ids: number[] = [];
	for (const entry of entries) {
		const match = PUZZLE_FILE.exec(entry);
		if (!match || match[1] === undefined) {
			continue;
		}
		const id = Number.parseInt(match[1], 10);
		if (!Number.isNaN(id) && !isPlaceholderId(id)) {
			ids.push(id);
		}
	}
	return ids.sort((a, b) => a - b);
}

/** Next id continues from the highest published id, skipping the reserved range. */
export function nextPuzzleId(ids: readonly number[]): number {
	const max = ids.reduce(
		(best, id) => (isPlaceholderId(id) ? best : Math.max(best, id)),
		0,
	);
	const next = max + 1;
	return isPlaceholderId(next) ? PLACEHOLDER_ID_MAX + 1 : next;
}

export interface ExistingPuzzles {
	puzzles: Puzzle[];
	warnings: string[];
}

export async function readExistingPuzzles(
	puzzlesDir: string,
): Promise<ExistingPuzzles> {
	const ids = await listPuzzleIds(puzzlesDir);
	const puzzles: Puzzle[] = [];
	const warnings: string[] = [];
	for (const id of ids) {
		const filePath = path.join(puzzlesDir, puzzleFileName(id));
		try {
			const parsed = PuzzleSchema.safeParse(
				JSON.parse(await readFile(filePath, "utf8")),
			);
			if (parsed.success) {
				puzzles.push(parsed.data);
			} else {
				warnings.push(
					`${filePath}: does not match the puzzle schema; ignored for context.`,
				);
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			warnings.push(`${filePath}: ${message}; ignored for context.`);
		}
	}
	return { puzzles, warnings };
}

export interface ContextState {
	categories: string[];
	wordCounts: Map<string, { count: number; display: string }>;
}

export function createContextState(puzzles: readonly Puzzle[]): ContextState {
	const state: ContextState = { categories: [], wordCounts: new Map() };
	for (const puzzle of puzzles) {
		addPuzzleToContext(state, puzzle);
	}
	return state;
}

export function addPuzzleToContext(state: ContextState, puzzle: Puzzle): void {
	for (const group of puzzle.groups) {
		state.categories.push(group.category);
		for (const word of group.words) {
			const key = normalizeEntry(word);
			const current = state.wordCounts.get(key);
			if (current) {
				current.count += 1;
			} else {
				state.wordCounts.set(key, { count: 1, display: word });
			}
		}
	}
}

export function toArchitectContext(state: ContextState): ArchitectContext {
	const overusedWords = [...state.wordCounts.values()]
		.filter((entry) => entry.count >= 2)
		.map((entry) => entry.display)
		.sort((a, b) => a.localeCompare(b, "es"));
	return { existingCategories: [...state.categories], overusedWords };
}

/** Tab-indented with a final newline: the shape the repo's Biome formatter accepts, so `pnpm check` passes on generated files. */
export async function writeJsonFile(
	filePath: string,
	data: unknown,
): Promise<void> {
	await mkdir(path.dirname(filePath), { recursive: true });
	const temporary = `${filePath}.${process.pid}.tmp`;
	await writeFile(temporary, `${JSON.stringify(data, null, "\t")}\n`, "utf8");
	await rename(temporary, filePath);
}

/**
 * Writes `puzzles/NNN.json` with keys in the order the app documents. A text
 * puzzle carries neither `tiles` nor `labels`, so existing files keep their shape.
 */
export async function writePuzzleFile(
	puzzlesDir: string,
	puzzle: Puzzle,
): Promise<string> {
	const filePath = path.join(puzzlesDir, puzzleFileName(puzzle.id));
	const ordered: Record<string, unknown> = {
		id: puzzle.id,
		language: puzzle.language,
		difficulty: puzzle.difficulty,
		...(puzzle.tiles === "pictogram" ? { tiles: puzzle.tiles } : {}),
		words: puzzle.words,
		groups: puzzle.groups,
		...(puzzle.tiles === "pictogram" ? { labels: puzzle.labels ?? {} } : {}),
		misdirections: puzzle.misdirections,
		validation: puzzle.validation,
	};
	await writeJsonFile(filePath, ordered);
	return filePath;
}
