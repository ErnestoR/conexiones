import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../config.js";
import { filenameForId } from "../game.js";
import type { RunLog } from "../pipeline/types.js";
import { listMetaFiles, puzzleMetaPath, runLogPath } from "./metadata.js";
import { type OutputDirs, repoPath } from "./output.js";
import { createJsonFile, listPuzzleFiles, toJsonText } from "./puzzles.js";

/** The app's daily schedule. The deploy writes it (`scripts/schedule-puzzles.ts` at the repo root); a replacement only empties it. */
function rotationPath(puzzlesDir: string): string {
	return path.join(puzzlesDir, "rotation.json");
}

/**
 * Puts an empty schedule in a staging folder, before its first puzzle, so the
 * old days leave with the old set however the staged files are put in place.
 * The deploy then starts the new set on the day it goes live.
 */
export async function stageEmptyRotation(puzzlesDir: string): Promise<void> {
	await createJsonFile(rotationPath(puzzlesDir), { entries: [] });
}

/** What `--replace-all` takes out. Placeholders (900-999) and run logs are never part of it. */
export interface PublishedSet {
	puzzleIds: number[];
	/** Every puzzle file, the daily schedule and every meta file, including a meta file whose puzzle is gone. */
	files: string[];
}

export async function readPublishedSet(
	dirs: OutputDirs,
): Promise<PublishedSet> {
	const puzzles = await listPuzzleFiles(dirs.puzzlesDir);
	const metaFiles = await listMetaFiles(dirs.generationDir);
	const rotation = rotationPath(dirs.puzzlesDir);
	return {
		puzzleIds: puzzles.map((file) => file.id),
		files: [
			...[...puzzles, ...metaFiles].map((file) => file.path),
			...(existsSync(rotation) ? [rotation] : []),
		],
	};
}

/**
 * Why git could not bring the published set back if it were replaced now, or
 * null when it can: both folders match the last commit and git tracks every
 * file of the set (an ignored file would be lost without showing as a change).
 */
export function unrecoverableReason(
	dirs: OutputDirs,
	published: PublishedSet,
): string | null {
	const git = (args: string[]) =>
		execFileSync("git", ["--no-optional-locks", ...args], {
			cwd: path.dirname(dirs.puzzlesDir),
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
		});
	try {
		const changes = git([
			"status",
			"--porcelain=v1",
			"--untracked-files=all",
			"--",
			dirs.puzzlesDir,
			dirs.generationDir,
		]).trimEnd();
		if (changes !== "") {
			return `puzzles/ or generation/ has uncommitted changes:\n${changes}`;
		}
		if (published.files.length > 0) {
			git(["ls-files", "--error-unmatch", "--", ...published.files]);
		}
		return null;
	} catch (error) {
		const stderr = (error as { stderr?: string }).stderr?.trim();
		return `git cannot vouch for puzzles/ and generation/: ${stderr || String(error)}`;
	}
}

export interface StagedBatch {
	/** `<staging>/<runId>`, removed once the swap is done. */
	root: string;
	runLog: RunLog;
}

export type SwapResult =
	{ ok: true; runLogPath: string } | { ok: false; reason: string };

/**
 * Moves the published set out and the staged batch in. Everything here is
 * synchronous so no signal handler can run halfway. When a step fails, every
 * file already moved goes back and the result says why; it throws only if
 * that undo fails too.
 */
export function swapPublishedSet(
	dirs: OutputDirs,
	published: PublishedSet,
	staged: StagedBatch,
): SwapResult {
	const moves: [from: string, to: string][] = published.files.map((file) => [
		file,
		path.join(staged.root, "replaced", path.basename(file)),
	]);
	const results = staged.runLog.results.map((line) => {
		const puzzlePath = path.join(dirs.puzzlesDir, filenameForId(line.id));
		const metaPath = puzzleMetaPath(dirs.generationDir, line.id);
		if (line.puzzlePath && line.metaPath) {
			moves.push(
				[path.resolve(REPO_ROOT, line.puzzlePath), puzzlePath],
				[path.resolve(REPO_ROOT, line.metaPath), metaPath],
			);
		}
		return {
			...line,
			puzzlePath: repoPath(puzzlePath),
			metaPath: repoPath(metaPath),
		};
	});
	moves.push([
		rotationPath(path.join(staged.root, "puzzles")),
		rotationPath(dirs.puzzlesDir),
	]);
	const logPath = runLogPath(dirs.generationDir, staged.runLog.runId);

	const done: typeof moves = [];
	try {
		for (const [from, to] of moves) {
			if (existsSync(to)) {
				throw new Error(`${to} already exists`);
			}
			mkdirSync(path.dirname(to), { recursive: true });
			renameSync(from, to);
			done.push([from, to]);
		}
		mkdirSync(path.dirname(logPath), { recursive: true });
		writeFileSync(logPath, toJsonText({ ...staged.runLog, results }), {
			flag: "wx",
		});
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		try {
			for (const [from, to] of done.reverse()) {
				renameSync(to, from);
			}
		} catch (undoError) {
			throw new Error(
				`Replacing the puzzles failed (${reason}) and so did undoing it. The new ones are in ${staged.root} or already in place; bring the old ones back from the repo root with: git restore puzzles generation`,
				{ cause: undoError },
			);
		}
		return { ok: false, reason };
	}
	rmSync(staged.root, { recursive: true, force: true });
	return { ok: true, runLogPath: logPath };
}

/** For a batch that stopped before the swap: what is on disk and where. */
export function describeStaging(root: string): string {
	const puzzlesDir = path.join(root, "puzzles");
	const count = existsSync(puzzlesDir)
		? readdirSync(puzzlesDir).filter((name) => /^\d+\.json$/.test(name)).length
		: 0;
	return count > 0
		? `The old set is untouched. ${count} accepted puzzle(s) are kept in ${puzzlesDir}, their metadata in ${path.join(root, "generation")}.`
		: "The old set is untouched. No puzzle had been accepted, so none is kept.";
}
