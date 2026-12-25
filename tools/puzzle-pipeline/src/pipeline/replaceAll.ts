import path from "node:path";
import type { ResolvedConfig } from "../config.js";
import type { Logger } from "../logger.js";
import type { OutputDirs } from "../persistence/output.js";
import { formatIdList, formatPuzzleId } from "../persistence/puzzles.js";
import { rejectedIdeasPath } from "../persistence/rejectedIdeas.js";
import {
	describeStaging,
	type PublishedSet,
	readPublishedSet,
	swapPublishedSet,
	UNDO_SWAP,
	unrecoverableReason,
} from "../persistence/replace.js";
import type { PipelineDeps } from "./generatePuzzle.js";
import { type BatchOptions, type BatchResult, runBatch } from "./runBatch.js";

/** `--replace-all` stopped before generating anything. */
export class ReplaceAllRefused extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ReplaceAllRefused";
	}
}

/** A replacement the user agreed to. */
export interface ReplacementPlan {
	runId: string;
	published: PublishedSet;
	/** `<staging>/<runId>`; the batch goes to its `puzzles/` and `generation/`. */
	stagingRoot: string;
}

export interface ConfirmOptions {
	runId: string;
	count: number;
	dryRun: boolean;
	/** `--yes`: skip the question. */
	yes: boolean;
	/** Asks the user; null when there is no terminal to ask in. */
	ask: ((question: string) => Promise<boolean>) | null;
	logger: Logger;
}

function countPuzzles(count: number): string {
	return `${count} puzzle${count === 1 ? "" : "s"}`;
}

/**
 * Says what `--replace-all` is about to replace and gets the go-ahead before
 * a single model call. Throws `ReplaceAllRefused` when git could not undo the
 * replacement or nobody agreed to it. A dry run only reports.
 */
export async function confirmReplacement(
	config: ResolvedConfig,
	options: ConfirmOptions,
): Promise<ReplacementPlan> {
	const { count, dryRun, logger } = options;
	const published = await readPublishedSet(config);
	const old = countPuzzles(published.puzzleIds.length);
	logger.info(
		`--replace-all: ${old} (${formatIdList(published.puzzleIds)}) and their metadata ${dryRun ? "would" : "will"} be replaced by ${count} new, numbered from 001.${
			published.kidsIds.length > 0
				? ` The kids puzzles stay (${formatIdList(published.kidsIds)}).`
				: ""
		}`,
	);
	const plan: ReplacementPlan = {
		runId: options.runId,
		published,
		stagingRoot: path.join(config.stagingDir, options.runId),
	};

	const taken = published.kidsIds.find((id) => id <= count);
	const clash =
		taken === undefined
			? null
			: `${count} new puzzles would need the number of kids puzzle ${formatPuzzleId(taken)}, which stays. Ask for fewer than ${taken}.`;
	const reason = unrecoverableReason(config, published);
	if (dryRun) {
		for (const why of [clash, reason]) {
			if (why) {
				logger.warn(`A real run would refuse: ${why}`);
			}
		}
		return plan;
	}
	if (clash) {
		throw new ReplaceAllRefused(`Refusing to replace: ${clash}`);
	}
	if (reason) {
		throw new ReplaceAllRefused(
			`Refusing to replace: ${reason}\nThe replaced puzzles must be in a commit so git can bring them back. Commit or discard the changes, then run again.`,
		);
	}
	if (options.yes) {
		return plan;
	}
	if (!options.ask) {
		throw new ReplaceAllRefused(
			"Refusing to replace: there is no terminal to ask for confirmation. Pass --yes to go ahead without the question.",
		);
	}
	logger.info(
		`The old set stays in place until all ${count} are accepted; after that it is still in git.`,
	);
	if (!(await options.ask(`Replace ${old}? [y/N] `))) {
		throw new ReplaceAllRefused("Cancelled: nothing was generated or changed.");
	}
	return plan;
}

export interface ReplaceAllResult {
	batch: BatchResult;
	/** False on a dry run and whenever the old set stayed. */
	replaced: boolean;
	/** What happened to the two sets, for the end of the run. */
	message: string;
}

/**
 * Generates the whole batch into staging, then swaps it with the published
 * set only when every requested puzzle was accepted and the published set is
 * still the one the user agreed to replace.
 */
export async function runReplaceAll(
	deps: PipelineDeps,
	plan: ReplacementPlan,
	options: Omit<BatchOptions, "output" | "runId">,
): Promise<ReplaceAllResult> {
	const { config } = deps;
	const staging: OutputDirs = {
		puzzlesDir: path.join(plan.stagingRoot, "puzzles"),
		generationDir: path.join(plan.stagingRoot, "generation"),
	};
	let batch: BatchResult;
	try {
		batch = await runBatch(deps, {
			...options,
			runId: plan.runId,
			output: staging,
		});
	} catch (error) {
		deps.logger.error(describeStaging(plan.stagingRoot));
		throw error;
	}
	const oldIds = `${countPuzzles(plan.published.puzzleIds.length)} (${formatIdList(plan.published.puzzleIds)})`;
	if (!batch.runLog) {
		return {
			batch,
			replaced: false,
			message:
				batch.totals.accepted === options.count
					? `Dry run: a real run would have replaced ${oldIds}.`
					: `Dry run: a real run would have kept the old set, ${batch.totals.accepted} of ${options.count} puzzles were accepted.`,
		};
	}
	const keepOld = (why: string): ReplaceAllResult => ({
		batch,
		replaced: false,
		message: `NOT replaced: ${why}\n${describeStaging(plan.stagingRoot)}`,
	});

	if (batch.totals.accepted < options.count) {
		return keepOld(
			`${batch.totals.accepted} of ${options.count} puzzles were accepted.`,
		);
	}
	const current = await readPublishedSet(config);
	if (current.files.join("\n") !== plan.published.files.join("\n")) {
		return keepOld("the published puzzles changed during the run.");
	}
	// A reviewer may turn an idea down during the run; the swap leaves the list alone.
	const reason = unrecoverableReason(config, current, [
		rejectedIdeasPath(config.generationDir),
	]);
	if (reason) {
		return keepOld(reason);
	}
	const swap = swapPublishedSet(config, current, {
		root: plan.stagingRoot,
		runLog: batch.runLog,
	});
	if (!swap.ok) {
		return keepOld(`moving the files failed and was undone (${swap.reason}).`);
	}
	return {
		batch: { ...batch, runLogPath: swap.runLogPath },
		replaced: true,
		message: [
			`Replaced ${oldIds} with ${countPuzzles(batch.lines.length)} (${formatIdList(batch.lines.map((line) => line.id))}).`,
			"Before you undo it, commit or move any newer puzzles: the undo also deletes those that are not committed.",
			`To undo before publishing, from the repo root: ${UNDO_SWAP}`,
		].join("\n"),
	};
}
