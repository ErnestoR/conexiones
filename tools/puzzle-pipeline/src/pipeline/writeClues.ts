import { clueIssues } from "../../../../src/data/clues.ts";
import type { ResolvedConfig } from "../config.js";
import {
	buildClueFeedback,
	buildCluesRequest,
	type ClueOrder,
	clueTask,
} from "../generation/clues.js";
import type { Logger } from "../logger.js";
import type { PromptSet } from "../prompts.js";
import { addCost } from "../provider/pricing.js";
import {
	addUsage,
	EMPTY_USAGE,
	type ProviderMessage,
	type StructuredCompletionProvider,
} from "../provider/types.js";
import type { Difficulty, Puzzle } from "../schema/puzzle.js";
import { canonicalText } from "../validation/normalize.js";
import { callProvider } from "./callProvider.js";
import type { ClueWriting, RejectedClue } from "./types.js";

export interface ClueDeps {
	provider: StructuredCompletionProvider;
	config: ResolvedConfig;
	prompts: Pick<PromptSet, "clues">;
	logger: Logger;
}

export type ClueResult = { writing: ClueWriting } & (
	| { ok: true; clues: Map<Difficulty, string> }
	| { ok: false; fatal: boolean; reasons: string[] }
);

/** The app's clue rules, and for a clue being replaced, that it is not the same one again. */
function issuesOf(
	puzzle: Puzzle,
	difficulty: Difficulty,
	clue: string,
): string[] {
	const group = puzzle.groups.find((entry) => entry.difficulty === difficulty);
	if (!group) {
		throw new Error(`Puzzle ${puzzle.id} has no ${difficulty} group.`);
	}
	const entries = group.words.map((word) => puzzle.labels?.[word] ?? word);
	return [
		...clueIssues(clue, { category: group.category, entries }),
		...(clue === group.clue ? ["is the one the editor turned down"] : []),
	];
}

/**
 * Writes the clues of the groups in `orders`, asking again, with the reasons,
 * for the ones that break a rule, up to `config.maxAttempts` calls. All or
 * nothing: a puzzle never ends up with some of its clues.
 */
export async function writeClues(
	deps: ClueDeps,
	puzzle: Puzzle,
	orders: readonly ClueOrder[],
	themeName: string | null,
): Promise<ClueResult> {
	const { config, prompts, logger } = deps;
	const label = `[${String(puzzle.id).padStart(3, "0")}]`;
	const clues = new Map<Difficulty, string>();
	const writing: ClueWriting = {
		rounds: [],
		usage: EMPTY_USAGE,
		costUsd: 0,
		latencyMs: 0,
	};
	const messages: ProviderMessage[] = [
		{ role: "user", content: clueTask(puzzle, orders, themeName) },
	];
	let pending = orders.map((order) => order.difficulty);
	let reasons: string[] = [];

	for (let round = 1; round <= config.maxAttempts; round += 1) {
		const call = await callProvider(
			deps,
			buildCluesRequest({
				role: config.roles.clues,
				prompt: prompts.clues,
				messages,
			}),
			prompts.clues,
		);
		writing.usage = addUsage(writing.usage, call.meta.usage);
		writing.costUsd = addCost(writing.costUsd, call.meta.costUsd);
		writing.latencyMs += call.meta.latencyMs;
		if (!call.ok) {
			writing.rounds.push({ call: call.meta, clues: [], rejected: [] });
			reasons = [call.error.message];
			logger.warn(`${label} clues, call ${round}: ${call.error.message}`);
			if (!call.error.retryable) {
				return { ok: false, fatal: true, reasons, writing };
			}
			continue;
		}

		const rejected: RejectedClue[] = [];
		for (const difficulty of pending) {
			const answer = call.output.clues.find(
				(entry) => entry.difficulty === difficulty,
			);
			const clue = canonicalText(answer?.clue ?? "");
			const issues = issuesOf(puzzle, difficulty, clue);
			if (issues.length === 0) {
				clues.set(difficulty, clue);
			} else {
				rejected.push({ difficulty, clue, issues });
			}
		}
		writing.rounds.push({
			call: call.meta,
			clues: call.output.clues,
			rejected,
		});
		if (rejected.length === 0) {
			return { ok: true, clues, writing };
		}
		pending = rejected.map(({ difficulty }) => difficulty);
		reasons = rejected.map(
			({ difficulty, issues }) =>
				`the ${difficulty} group's clue ${issues.join("; ")}`,
		);
		logger.warn(
			`${label} clues, call ${round}: ${pending.join(", ")} turned down by the rules`,
		);
		messages.push(
			{ role: "assistant", content: JSON.stringify(call.output, null, 2) },
			{ role: "user", content: buildClueFeedback(rejected) },
		);
	}
	return { ok: false, fatal: false, reasons, writing };
}
