import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
	PACKAGE_DIR,
	type ResolvedConfig,
	resolveConfig,
} from "../src/config.js";
import { silentLogger } from "../src/logger.js";
import type {
	PipelineDeps,
	PuzzlePlan,
} from "../src/pipeline/generatePuzzle.js";
import { loadPrompts } from "../src/prompts.js";
import {
	fixtureVariant,
	SAMPLE_ARCHITECT_OUTPUT,
} from "../src/provider/fixtures.js";
import type { StructuredCompletionProvider } from "../src/provider/types.js";
import {
	type ArchitectOutput,
	DIFFICULTIES,
	type Difficulty,
	type Group,
	type Puzzle,
} from "../src/schema/puzzle.js";
import type { SolverGroup, SolverOutput } from "../src/schema/solver.js";
import type { UsedContent } from "../src/validation/repeats.js";

export interface TempDirs {
	root: string;
	puzzlesDir: string;
	generationDir: string;
}

export async function createTempDirs(): Promise<TempDirs> {
	const root = await mkdtemp(path.join(os.tmpdir(), "conexiones-pipeline-"));
	return {
		root,
		puzzlesDir: path.join(root, "puzzles"),
		generationDir: path.join(root, "generation"),
	};
}

/** No earlier puzzles: nothing to repeat. */
export const NOTHING_USED: UsedContent = {
	categories: [],
	entries: [],
	groups: [],
	rejected: [],
};

/** The plan of a puzzle whose day does not matter to the test. */
export const anyDay = async (): Promise<PuzzlePlan> => ({
	date: "2026-12-26",
	used: NOTHING_USED,
});

/** The published puzzle of a number: its words (`Piano 102` in #1) are in no fixture an architect returns. */
export function publishedPuzzle(id: number): Puzzle {
	return {
		...fixtureVariant(100 + id).candidate,
		id,
		difficulty: "hard",
		tiles: "text",
		labels: undefined,
	};
}

/** Writes a schema-valid puzzle file the way a published one looks on disk. */
export async function seedPuzzle(
	puzzlesDir: string,
	id: number,
	{
		notes = "seed",
		date,
		puzzle: patch,
	}: { notes?: string; date?: string; puzzle?: Partial<Puzzle> } = {},
): Promise<void> {
	await mkdir(puzzlesDir, { recursive: true });
	const base = publishedPuzzle(id);
	const puzzle: Puzzle = {
		...base,
		...patch,
		...(date === undefined ? {} : { date }),
		validation: { ...base.validation, editorialNotes: notes },
	};
	await writeFile(
		path.join(puzzlesDir, `${String(id).padStart(3, "0")}.json`),
		JSON.stringify(puzzle),
	);
}

export async function seedMeta(
	generationDir: string,
	id: number,
	text = `{"seed":${id}}`,
): Promise<void> {
	await mkdir(generationDir, { recursive: true });
	await writeFile(
		path.join(generationDir, `${String(id).padStart(3, "0")}.meta.json`),
		text,
	);
}

/** Every file under `dir` by relative path, for "nothing else changed" assertions. */
export async function snapshot(dir: string): Promise<Record<string, string>> {
	const entries = await readdir(dir, { recursive: true, withFileTypes: true });
	const files = entries
		.filter((entry) => entry.isFile())
		.map((entry) => path.join(entry.parentPath, entry.name))
		.sort();
	return Object.fromEntries(
		await Promise.all(
			files.map(async (file) => [
				path.relative(dir, file),
				await readFile(file, "utf8"),
			]),
		),
	);
}

/** The real config.json with paths redirected to temp dirs and optional JSON overrides. */
export function testConfig(
	dirs: TempDirs,
	patch: (raw: Record<string, unknown>) => void = () => {},
): ResolvedConfig {
	const raw = JSON.parse(
		readFileSync(path.join(PACKAGE_DIR, "config.json"), "utf8"),
	) as Record<string, unknown>;
	raw.paths = {
		...(raw.paths as Record<string, string>),
		puzzles: dirs.puzzlesDir,
		generation: dirs.generationDir,
		staging: path.join(dirs.root, "staging"),
	};
	patch(raw);
	return resolveConfig(raw, {
		packageDir: PACKAGE_DIR,
		configPath: "test-config.json",
	});
}

export function testDeps(
	provider: StructuredCompletionProvider,
	config: ResolvedConfig,
): PipelineDeps {
	return {
		provider,
		config,
		prompts: loadPrompts(config),
		logger: silentLogger,
	};
}

export function cloneCandidate(): ArchitectOutput {
	return structuredClone(SAMPLE_ARCHITECT_OUTPUT);
}

/** One harmless clue per group, as the clue writer returns them. */
export function sampleClues(
	overrides: Partial<Record<Difficulty, string>> = {},
): { difficulty: Difficulty; clue: string }[] {
	return DIFFICULTIES.map((difficulty) => ({
		difficulty,
		clue: overrides[difficulty] ?? `Míralas con calma, ${difficulty}.`,
	}));
}

export function groupWords(
	candidate: ArchitectOutput,
	difficulty: Group["difficulty"],
): string[] {
	const group = candidate.groups.find(
		(entry) => entry.difficulty === difficulty,
	);
	if (!group) {
		throw new Error(`no ${difficulty} group in candidate`);
	}
	return [...group.words];
}

export function solverGroup(
	words: string[],
	overrides: Partial<SolverGroup> = {},
): SolverGroup {
	return {
		words,
		category: overrides.category ?? words.join("/"),
		explanation: overrides.explanation ?? "",
		confidence: overrides.confidence ?? 0.8,
		estimatedDifficulty: overrides.estimatedDifficulty ?? "green",
	};
}

export function solverReport(
	solution: SolverGroup[],
	overrides: Partial<SolverOutput> = {},
): SolverOutput {
	return {
		solution,
		complete: overrides.complete ?? true,
		overallConfidence: overrides.overallConfidence ?? 0.8,
		alternativeCompleteSolutions: overrides.alternativeCompleteSolutions ?? [],
		redHerrings: overrides.redHerrings ?? [],
		obscureWords: overrides.obscureWords ?? [],
		unnaturalExpressions: overrides.unnaturalExpressions ?? [],
		invalidCategories: overrides.invalidCategories ?? [],
		notes: overrides.notes ?? "",
	};
}

export function upper(words: readonly string[]): string[] {
	return words.map((word) => word.toLocaleUpperCase("es-MX"));
}

export function pick<T>(items: readonly T[], index: number): T {
	const item = items[index];
	if (item === undefined) {
		throw new Error(`no item at index ${index}`);
	}
	return item;
}

export function groupAt(candidate: ArchitectOutput, index: number): Group {
	return pick(candidate.groups, index);
}
