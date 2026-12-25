import { batchType, type Days, localDate, pickDate } from "../days.js";
import { createRunId, writeRunLog } from "../persistence/metadata.js";
import {
	nextFreeId,
	type OutputDirs,
	repoPath,
} from "../persistence/output.js";
import {
	formatPuzzleId,
	nextPuzzleId,
	readExistingPuzzles,
} from "../persistence/puzzles.js";
import { readRejectedIdeas } from "../persistence/rejectedIdeas.js";
import { addCost } from "../provider/pricing.js";
import { addUsage, EMPTY_USAGE } from "../provider/types.js";
import type { Audience, Puzzle } from "../schema/puzzle.js";
import { usedContent } from "../validation/repeats.js";
import {
	generatePuzzle,
	PIPELINE_VERSION,
	type PipelineDeps,
	type PuzzlePlan,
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
 * published set, and each puzzle saved meanwhile, here or by another run, adds
 * to it. A puzzle has its day before the first model call, and a failed one
 * leaves it to the next.
 */
export async function runBatch(
	deps: PipelineDeps,
	options: BatchOptions,
): Promise<BatchResult> {
	const { config, logger } = deps;
	const now = deps.now ?? (() => new Date());
	const startedAt = now();
	const runId = options.runId ?? createRunId(startedAt);

	/** Kids puzzles are held only against kids puzzles, and ordinary ones only against ordinary ones. */
	const sameAudience = (other: { audience?: Audience | undefined }) =>
		other.audience === config.output.audience;
	const existing = await readExistingPuzzles(config.puzzlesDir);
	for (const warning of existing.warnings) {
		logger.warn(warning);
	}
	// Like the earlier puzzles, what was turned down is nothing to a fixture.
	const readRejected = async () =>
		options.mock
			? []
			: (await readRejectedIdeas(config.generationDir)).filter(sameAudience);
	let rejected = await readRejected();
	const output = options.output ?? config;
	const startingId = await nextFreeId(output);
	const days = options.days ?? { from: localDate(startedAt) };
	const type = batchType(config);
	const { commission } = config;
	const about = commission
		? ` about ${commission.theme?.name ?? "one subject"}`
		: "";
	const when =
		"on" in days ? ` for ${days.on}` : ` for the free days from ${days.from}`;
	logger.info(
		`Run ${runId}: ${options.count} ${config.output.audience ?? config.output.difficulty}${config.output.tiles === "pictogram" ? " pictogram" : ""} puzzle(s)${about}${when}, starting at id ${startingId}, ${options.mock ? 0 : existing.puzzles.filter(sameAudience).length} earlier puzzle(s) not to repeat${
			options.dryRun ? " (dry run, nothing will be written)" : ""
		}`,
	);

	const results: PuzzleGenerationResult[] = [];
	const accepted: Puzzle[] = [];
	const lines: RunResultLine[] = [];
	const plan = async (): Promise<PuzzlePlan | null> => {
		const saved = await readExistingPuzzles(output.puzzlesDir);
		const own = new Set(accepted.map(({ id }) => id));
		const added = [
			...saved.puzzles.filter(({ id }) => !own.has(id)),
			...accepted,
		];
		const date = pickDate(days, type, added);
		if (date === null) {
			return null;
		}
		// Fixture puzzles are only held against each other: they are not new, and one day the real set will share their words.
		// A replaced set is in another folder and still counts.
		const earlier = options.mock
			? accepted
			: [...(options.output ? existing.puzzles : []), ...added];
		// A reviewer may add one while the batch runs; a half-edited list waits for the next look.
		rejected = await readRejected().catch(() => rejected);
		return {
			date,
			used: usedContent(
				earlier.filter(sameAudience),
				config.output.tiles,
				date,
				rejected,
			),
		};
	};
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
			plan,
			runId,
			output: options.dryRun ? null : output,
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
			const { id, files } = result;
			if (files) {
				if (id !== nextId) {
					logger.warn(
						`[${formatPuzzleId(nextId)}] was taken during the run; saved as ${formatPuzzleId(id)}`,
					);
				}
				logger.info(
					`[${formatPuzzleId(id)}] wrote ${files.puzzlePath}, for ${result.puzzle.date}, and ${files.metaPath}`,
				);
			}
			accepted.push(result.puzzle);
			lines.push({
				id,
				ok: true,
				date: result.puzzle.date ?? null,
				attempts: summary.attemptsUsed,
				score: summary.finalScore,
				status: summary.reconciliationStatus,
				costUsd: summary.costUsd,
				puzzlePath: files && repoPath(files.puzzlePath),
				metaPath: files && repoPath(files.metaPath),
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
