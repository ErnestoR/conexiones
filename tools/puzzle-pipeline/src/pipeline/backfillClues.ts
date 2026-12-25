import { readFile } from "node:fs/promises";
import type { ThemeList } from "../commission.js";
import { THEMES } from "../game.js";
import type { ClueOrder } from "../generation/clues.js";
import { createRunId, writeRunLog } from "../persistence/metadata.js";
import {
	formatPuzzleId,
	listPuzzleFiles,
	writeCluesToFile,
} from "../persistence/puzzles.js";
import { loadPrompt } from "../prompts.js";
import { addCost } from "../provider/pricing.js";
import { addUsage, EMPTY_USAGE } from "../provider/types.js";
import { type Difficulty, PuzzleSchema } from "../schema/puzzle.js";
import type { ClueRunLog } from "./types.js";
import { type ClueDeps, writeClues } from "./writeClues.js";

export interface BackfillOptions {
	/** Only these puzzles; all of them when it is empty. */
	ids: readonly number[];
	/** Write again the clue of one group of the one puzzle in `ids`, telling the writer what was wrong with it. */
	rewrite?: { difficulty: Difficulty; feedback: string } | null;
	dryRun: boolean;
	now?: () => Date;
}

export interface BackfillResult {
	log: ClueRunLog;
	logPath: string | null;
}

/**
 * Writes the clues that published puzzles lack, one puzzle at a time, and
 * nothing else in their files. A puzzle that has all of its clues costs no
 * call, so it can run again, or go on where an interrupted run stopped.
 */
export async function backfillClues(
	deps: ClueDeps,
	options: BackfillOptions,
): Promise<BackfillResult> {
	const { config, logger } = deps;
	const now = options.now ?? (() => new Date());
	const startedAt = now();
	const files = await listPuzzleFiles(config.puzzlesDir);
	for (const id of options.ids) {
		if (!files.some((file) => file.id === id)) {
			throw new Error(
				`There is no puzzle ${formatPuzzleId(id)} in ${config.puzzlesDir}.`,
			);
		}
	}
	const themes: ThemeList = THEMES;
	const kids = {
		clues: loadPrompt(
			config.packageDir,
			"clues.kids",
			config.audiences.kids.promptVersions.clues,
		),
	};
	const log: ClueRunLog = {
		runId: `${createRunId(startedAt)}-clues`,
		startedAt: startedAt.toISOString(),
		finishedAt: "",
		provider: config.provider,
		feedback: options.rewrite ?? null,
		results: [],
		totals: {
			written: 0,
			failed: 0,
			usage: EMPTY_USAGE,
			costUsd: 0,
			latencyMs: 0,
		},
	};

	for (const { id, path } of files) {
		if (options.ids.length > 0 && !options.ids.includes(id)) {
			continue;
		}
		const text = await readFile(path, "utf8");
		const puzzle = PuzzleSchema.parse(JSON.parse(text));
		const orders: ClueOrder[] = options.rewrite
			? [options.rewrite]
			: puzzle.groups
					.filter((group) => !group.clue)
					.map(({ difficulty }) => ({ difficulty }));
		if (orders.length === 0) {
			continue;
		}
		const result = await writeClues(
			puzzle.audience ? { ...deps, prompts: kids } : deps,
			puzzle,
			orders,
			puzzle.theme ? (themes[puzzle.theme]?.name ?? null) : null,
		);
		const { writing } = result;
		log.results.push({
			id,
			ok: result.ok,
			groups: orders.map(({ difficulty }) => difficulty),
			reasons: result.ok ? [] : result.reasons,
			...writing,
		});
		log.totals = {
			written: log.totals.written + (result.ok ? orders.length : 0),
			failed: log.totals.failed + (result.ok ? 0 : orders.length),
			usage: addUsage(log.totals.usage, writing.usage),
			costUsd: addCost(log.totals.costUsd, writing.costUsd),
			latencyMs: log.totals.latencyMs + writing.latencyMs,
		};
		if (result.ok) {
			if (!options.dryRun) {
				await writeCluesToFile(path, text, result.clues);
			}
			// Never the clues themselves: whoever runs this may still want to play.
			logger.info(
				`[${formatPuzzleId(id)}] ${options.dryRun ? "would write" : "wrote"} ${orders.length} clue(s) in ${writing.rounds.length} call(s)`,
			);
			continue;
		}
		logger.error(
			`[${formatPuzzleId(id)}] no clues written after ${writing.rounds.length} call(s)`,
		);
		if (result.fatal) {
			logger.error(`Stopping: ${result.reasons.at(-1)}`);
			break;
		}
	}

	log.finishedAt = now().toISOString();
	const logPath =
		options.dryRun || log.results.length === 0
			? null
			: await writeRunLog(config.generationDir, log);
	return { log, logPath };
}
