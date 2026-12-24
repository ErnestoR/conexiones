import { batchType, type Days, localDate, pickDate } from "../days.js";
import { createRunId, writeRunLog } from "../persistence/metadata.js";
import {
	nextFreeId,
	type OutputDirs,
	repoPath,
	saveAcceptedPuzzle,
} from "../persistence/output.js";
import {
	formatPuzzleId,
	nextPuzzleId,
	readExistingPuzzles,
} from "../persistence/puzzles.js";
import { addCost } from "../provider/pricing.js";
import { addUsage, EMPTY_USAGE } from "../provider/types.js";
import type { Puzzle } from "../schema/puzzle.js";
import { usedContent } from "../validation/repeats.js";
import {
	generatePuzzle,
	PIPELINE_VERSION,
	type PipelineDeps,
	snapshotConfig,
} from "./generatePuzzle.js";
import type { PuzzleGenerationResult, RunLog, RunResultLine } from "./types.js";

export interface BatchOptions {
	count: number;
	dryRun: boolean;
	mock?: boolean;
	/** Which days the puzzles get (default: the free ones from today). */
	days?: Days;
	runId?: string;
	/** Where files go and ids continue from: the published folders unless `--replace-all` stages the batch. */
	output?: OutputDirs;
}

export interface BatchResult {
	runId: string;
	startingId: number;
	results: PuzzleGenerationResult[];
	lines: RunResultLine[];
	totals: RunLog["totals"];
	/** Null in a dry run, like `runLogPath`. */
	runLog: RunLog | null;
	runLogPath: string | null;
}

/**
 * Generates up to `count` puzzles, continuing from the highest id in the
 * output folders and never touching a file that is already there. A failed
 * puzzle does not consume an id. What a puzzle must not repeat starts from the
 * published set, and each accepted puzzle adds to it for the rest of the batch.
 * A puzzle gets its day once it is accepted, so a failed one uses none either.
 */
export async function runBatch(
	deps: PipelineDeps,
	options: BatchOptions,
): Promise<BatchResult> {
	const { config, logger } = deps;
	const now = deps.now ?? (() => new Date());
	const startedAt = now();
	const runId = options.runId ?? createRunId(startedAt);

	const existing = await readExistingPuzzles(config.puzzlesDir);
	for (const warning of existing.warnings) {
		logger.warn(warning);
	}
	const output = options.output ?? config;
	const startingId = await nextFreeId(output);
	// Fixture puzzles are only held against each other: they are not new, and one day the real set will share their words.
	const earlier = options.mock ? [] : [...existing.puzzles];
	const days = options.days ?? { from: localDate(startedAt) };
	const type = batchType(config);
	const { commission } = config;
	const about = commission
		? ` about ${commission.theme?.name ?? "one subject"}`
		: "";
	const when =
		"on" in days ? ` for ${days.on}` : ` for the free days from ${days.from}`;
	logger.info(
		`Run ${runId}: ${options.count} ${config.output.difficulty}${config.output.tiles === "pictogram" ? " pictogram" : ""} puzzle(s)${about}${when}, starting at id ${startingId}, ${earlier.length} earlier puzzle(s) not to repeat${
			options.dryRun ? " (dry run, nothing will be written)" : ""
		}`,
	);

	const results: PuzzleGenerationResult[] = [];
	const accepted: Puzzle[] = [];
	const lines: RunResultLine[] = [];
	let nextId = startingId;
	let totals: RunLog["totals"] = {
		accepted: 0,
		failed: 0,
		usage: EMPTY_USAGE,
		costUsd: 0,
		latencyMs: 0,
	};

	for (let index = 0; index < options.count; index += 1) {
		let result = await generatePuzzle(deps, {
			id: nextId,
			used: usedContent(earlier, config.output.tiles),
			runId,
		});
		if (result.ok) {
			// Read again: another run may have saved puzzles since this one started.
			const saved = await readExistingPuzzles(output.puzzlesDir);
			const date = pickDate(days, type, [...saved.puzzles, ...accepted]);
			result = { ...result, puzzle: { ...result.puzzle, date } };
			accepted.push(result.puzzle);
		}
		results.push(result);
		const summary = result.ok ? result.meta.summary : result.failure.summary;
		totals = {
			accepted: totals.accepted + (result.ok ? 1 : 0),
			failed: totals.failed + (result.ok ? 0 : 1),
			usage: addUsage(totals.usage, summary.usage),
			costUsd: addCost(totals.costUsd, summary.costUsd),
			latencyMs: totals.latencyMs + summary.latencyMs,
		};

		if (result.ok) {
			const saved = options.dryRun
				? null
				: await saveAcceptedPuzzle(output, result);
			const id = saved?.puzzle.id ?? result.id;
			if (saved) {
				if (id !== result.id) {
					logger.warn(
						`[${formatPuzzleId(result.id)}] was taken during the run; saved as ${formatPuzzleId(id)}`,
					);
				}
				logger.info(
					`[${formatPuzzleId(id)}] wrote ${saved.puzzlePath}, for ${result.puzzle.date}, and ${saved.metaPath}`,
				);
			}
			earlier.push({ ...result.puzzle, id });
			lines.push({
				id,
				ok: true,
				date: result.puzzle.date ?? null,
				attempts: summary.attemptsUsed,
				score: summary.finalScore,
				status: summary.reconciliationStatus,
				costUsd: summary.costUsd,
				puzzlePath: saved && repoPath(saved.puzzlePath),
				metaPath: saved && repoPath(saved.metaPath),
				rejectionReasons: [],
			});
			nextId = nextPuzzleId([id]);
			continue;
		}

		lines.push({
			id: result.id,
			ok: false,
			date: null,
			attempts: summary.attemptsUsed,
			score: summary.finalScore,
			status: summary.reconciliationStatus,
			costUsd: summary.costUsd,
			puzzlePath: null,
			metaPath: null,
			rejectionReasons: result.failure.rejectionReasons,
		});
		if (result.failure.fatal) {
			logger.error(
				`Stopping the batch: ${result.failure.rejectionReasons.at(-1) ?? "fatal provider error"}`,
			);
			break;
		}
	}

	let runLog: RunLog | null = null;
	let runLogPath: string | null = null;
	if (!options.dryRun) {
		runLog = {
			runId,
			pipelineVersion: PIPELINE_VERSION,
			startedAt: startedAt.toISOString(),
			finishedAt: now().toISOString(),
			dryRun: options.dryRun,
			mock: options.mock ?? false,
			config: {
				...snapshotConfig(config, deps.prompts),
				batchSize: options.count,
			},
			context: { existingPuzzleCount: existing.puzzles.length, startingId },
			results: lines,
			failures: results.flatMap((result) =>
				result.ok ? [] : [result.failure],
			),
			totals,
		};
		runLogPath = await writeRunLog(output.generationDir, runLog);
	}

	return { runId, startingId, results, lines, totals, runLog, runLogPath };
}
