import {
	link,
	mkdir,
	readdir,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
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

/** `006-010` when the ids are consecutive, otherwise `006, 007, 009`. */
export function formatIdList(ids: readonly number[]): string {
	const sorted = [...new Set(ids)].sort((a, b) => a - b);
	const first = sorted[0];
	const last = sorted.at(-1);
	if (first === undefined || last === undefined) {
		return "none";
	}
	return sorted.length > 1 && last - first === sorted.length - 1
		? `${formatPuzzleId(first)}-${formatPuzzleId(last)}`
		: sorted.map(formatPuzzleId).join(", ");
}

export function puzzleFileName(id: number): string {
	return `${formatPuzzleId(id)}.json`;
}

export interface NumberedFile {
	id: number;
	path: string;
}

/** Files of `dir` whose name matches `pattern` (first group: the id), by id, excluding the reserved range. */
export async function listNumberedFiles(
	dir: string,
	pattern: RegExp,
): Promise<NumberedFile[]> {
	let entries: string[];
	try {
		entries = await readdir(dir);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") {
			return [];
		}
		throw error;
	}
	const files: NumberedFile[] = [];
	for (const entry of entries) {
		const match = pattern.exec(entry);
		if (!match || match[1] === undefined) {
			continue;
		}
		const id = Number.parseInt(match[1], 10);
		if (!Number.isNaN(id) && !isPlaceholderId(id)) {
			files.push({ id, path: path.join(dir, entry) });
		}
	}
	return files.sort((a, b) => a.id - b.id);
}

export function listPuzzleFiles(puzzlesDir: string): Promise<NumberedFile[]> {
	return listNumberedFiles(puzzlesDir, PUZZLE_FILE);
}

/** Published ids, read from file names, excluding the reserved range. */
export async function listPuzzleIds(puzzlesDir: string): Promise<number[]> {
	return (await listPuzzleFiles(puzzlesDir)).map((file) => file.id);
}

/** Next id continues from the highest id in use, skipping the reserved range. Gaps are never filled. */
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
export function toJsonText(data: unknown): string {
	return `${JSON.stringify(data, null, "\t")}\n`;
}

/**
 * Creates a file in one step and fails with `EEXIST` when the name is taken:
 * the pipeline has no write that can replace an existing file (`link` refuses
 * where `rename` would overwrite).
 */
export async function createJsonFile(
	filePath: string,
	data: unknown,
): Promise<void> {
	await mkdir(path.dirname(filePath), { recursive: true });
	const temporary = `${filePath}.${process.pid}.tmp`;
	await writeFile(temporary, toJsonText(data), "utf8");
	try {
		await link(temporary, filePath);
	} finally {
		await rm(temporary, { force: true });
	}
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
	await createJsonFile(filePath, ordered);
	return filePath;
}
