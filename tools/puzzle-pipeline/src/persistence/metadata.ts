import path from "node:path";
import type {
	ClueRunLog,
	PuzzleGenerationMeta,
	RunLog,
} from "../pipeline/types.js";
import {
	createJsonFile,
	formatPuzzleId,
	listNumberedFiles,
	type NumberedFile,
} from "./puzzles.js";

const META_FILE = /^(\d{3,})\.meta\.json$/;

export function createRunId(now: Date): string {
	const stamp = now
		.toISOString()
		.replace(/[:.]/g, "-")
		.replace(/-\d{3}Z$/, "Z");
	const suffix = Math.random().toString(36).slice(2, 6);
	return `${stamp}-${suffix}`;
}

export function puzzleMetaPath(generationDir: string, id: number): string {
	return path.join(generationDir, `${formatPuzzleId(id)}.meta.json`);
}

export function listMetaFiles(generationDir: string): Promise<NumberedFile[]> {
	return listNumberedFiles(generationDir, META_FILE);
}

export function runLogPath(generationDir: string, runId: string): string {
	return path.join(generationDir, "runs", `${runId}.json`);
}

export async function writePuzzleMeta(
	generationDir: string,
	meta: PuzzleGenerationMeta,
): Promise<string> {
	const filePath = puzzleMetaPath(generationDir, meta.id);
	await createJsonFile(filePath, meta);
	return filePath;
}

export async function writeRunLog(
	generationDir: string,
	run: RunLog | ClueRunLog,
): Promise<string> {
	const filePath = runLogPath(generationDir, run.runId);
	await createJsonFile(filePath, run);
	return filePath;
}
