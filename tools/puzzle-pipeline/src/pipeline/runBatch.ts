import {
	createRunId,
	writePuzzleMeta,
	writeRunLog,
} from "../persistence/metadata.js";
import {
	addPuzzleToContext,
	createContextState,
	isPlaceholderId,
	listPuzzleIds,
	nextPuzzleId,
	PLACEHOLDER_ID_MAX,
	readExistingPuzzles,
	toArchitectContext,
	writePuzzleFile,
} from "../persistence/puzzles.js";
import { addCost } from "../provider/pricing.js";
import { addUsage, EMPTY_USAGE } from "../provider/types.js";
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
	runId?: string;
}

export interface BatchResult {
	runId: string;
	startingId: number;
	results: PuzzleGenerationResult[];
	lines: RunResultLine[];
	totals: RunLog["totals"];
	runLogPath: string | null;
}

/**
 * Generates up to `count` puzzles with consecutive ids, continuing from the
 * highest published id. A failed puzzle does not consume an id. Accepted
 * puzzles immediately widen the avoid-lists for the rest of the batch.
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
	const startingId = nextPuzzleId(await listPuzzleIds(config.puzzlesDir));
	const state = createContextState(existing.puzzles);
	logger.info(
		`Run ${runId}: ${options.count} ${config.output.difficulty}${config.output.tiles === "pictogram" ? " pictogram" : ""} puzzle(s) starting at id ${startingId}, ${existing.puzzles.length} published puzzle(s) in context${
			options.dryRun ? " (dry run, nothing will be written)" : ""
		}`,
	);

	const results: PuzzleGenerationResult[] = [];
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
		const result = await generatePuzzle(deps, {
			id: nextId,
			context: toArchitectContext(state),
			runId,
		});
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
			let puzzlePath: string | null = null;
			let metaPath: string | null = null;
			if (!options.dryRun) {
				puzzlePath = await writePuzzleFile(config.puzzlesDir, result.puzzle);
				metaPath = await writePuzzleMeta(config.generationDir, result.meta);
				logger.info(
					`[${String(result.id).padStart(3, "0")}] wrote ${puzzlePath} and ${metaPath}`,
				);
			}
			addPuzzleToContext(state, result.puzzle);
			lines.push({
				id: result.id,
				ok: true,
				attempts: summary.attemptsUsed,
				score: summary.finalScore,
				status: summary.reconciliationStatus,
				costUsd: summary.costUsd,
				puzzlePath,
				metaPath,
				rejectionReasons: [],
			});
			nextId += 1;
			if (isPlaceholderId(nextId)) {
				nextId = PLACEHOLDER_ID_MAX + 1;
			}
			continue;
		}

		lines.push({
			id: result.id,
			ok: false,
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

	let runLogPath: string | null = null;
	if (!options.dryRun) {
		const runLog: RunLog = {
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
		runLogPath = await writeRunLog(config.generationDir, runLog);
	}

	return { runId, startingId, results, lines, totals, runLogPath };
}
