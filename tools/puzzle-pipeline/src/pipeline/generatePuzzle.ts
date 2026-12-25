import type { ResolvedConfig } from "../config.js";
import { startingWorlds } from "../days.js";
import { dropEmptyDecoys } from "../evaluation/decoys.js";
import { buildJudgeRequest, shouldInvokeJudge } from "../evaluation/judge.js";
import {
	type ReconciliationStatus,
	reconcile,
} from "../evaluation/reconcile.js";
import { scoreCandidate } from "../evaluation/scoring.js";
import { buildSolverRequest } from "../evaluation/solver.js";
import {
	buildArchitectRequest,
	type PriorAttempt,
} from "../generation/architect.js";
import {
	buildEditorialFeedback,
	buildEvaluationUnavailableFeedback,
	buildOutputErrorFeedback,
	buildStructuralFeedback,
} from "../generation/feedback.js";
import type { Logger } from "../logger.js";
import { withSaveLock } from "../persistence/lock.js";
import { type OutputDirs, saveAcceptedPuzzle } from "../persistence/output.js";
import { withClue } from "../persistence/puzzles.js";
import type { PromptSet } from "../prompts.js";
import { addCost } from "../provider/pricing.js";
import {
	addUsage,
	EMPTY_USAGE,
	type StructuredCompletionProvider,
} from "../provider/types.js";
import {
	type ArchitectOutput,
	BOARD_SIZE,
	labelMap,
	type Puzzle,
	sortGroups,
} from "../schema/puzzle.js";
import { shuffleBoard } from "../shuffle.js";
import { canonicalizeCandidate } from "../validation/canonicalize.js";
import {
	repeatIssues,
	reuseLimit,
	type UsedContent,
} from "../validation/repeats.js";
import {
	type ValidationIssue,
	type ValidationResult,
	validateStructure,
} from "../validation/structural.js";
import { callProvider } from "./callProvider.js";
import type {
	AttemptRecord,
	CallMeta,
	ClueWriting,
	GenerationConfigSnapshot,
	GenerationSummary,
	PuzzleFailure,
	PuzzleGenerationMeta,
	PuzzleGenerationResult,
} from "./types.js";
import { writeClues } from "./writeClues.js";

export const PIPELINE_VERSION = "1.0.0";

/** How many clashes with another run's new puzzle a puzzle gets an attempt back for. */
export const MAX_CLASHES = 3;

export interface PipelineDeps {
	provider: StructuredCompletionProvider;
	config: ResolvedConfig;
	prompts: PromptSet;
	logger: Logger;
	now?: () => Date;
}

export function snapshotConfig(
	config: ResolvedConfig,
	prompts: PromptSet,
): GenerationConfigSnapshot {
	return {
		provider: config.provider,
		models: {
			architect: config.roles.architect.model,
			solver: config.roles.solver.model,
			judge: config.roles.judge.model,
			clues: config.roles.clues.model,
		},
		promptVersions: {
			architect: config.roles.architect.promptVersion,
			solver: config.roles.solver.promptVersion,
			judge: config.roles.judge.promptVersion,
			clues: config.roles.clues.promptVersion,
		},
		effort: {
			architect: config.roles.architect.effort,
			solver: config.roles.solver.effort,
			judge: config.roles.judge.effort,
			clues: config.roles.clues.effort,
		},
		judgeMode: config.roles.judge.mode,
		maxAttempts: config.maxAttempts,
		difficulty: {
			tier: config.output.difficulty,
			promptVersion: prompts.difficulty.version,
			promptSha256: prompts.difficulty.sha256,
		},
		tiles: {
			kind: config.output.tiles,
			promptVersion: prompts.tiles?.version ?? null,
			promptSha256: prompts.tiles?.sha256 ?? null,
		},
		subject:
			config.commission && prompts.subject
				? {
						text: config.commission.subject,
						theme: config.commission.theme?.id ?? null,
						promptVersion: prompts.subject.version,
						promptSha256: prompts.subject.sha256,
					}
				: null,
		scoring: config.scoring,
		shuffleSeedSalt: config.shuffleSeedSalt,
		...(config.output.audience ? { audience: config.output.audience } : {}),
	};
}

export function summarizeAttempts(
	attempts: readonly AttemptRecord[],
	clues: ClueWriting | null = null,
): GenerationSummary {
	const accepted =
		attempts.find((attempt) => attempt.decision === "accepted") ?? null;
	const last = attempts[attempts.length - 1] ?? null;
	const spent = clues ? [...attempts, clues] : attempts;
	const usage = spent.reduce(
		(sum, part) => addUsage(sum, part.usage),
		EMPTY_USAGE,
	);
	const costUsd = spent.reduce<number | null>(
		(sum, part) => addCost(sum, part.costUsd),
		0,
	);
	return {
		attemptsUsed: attempts.length,
		acceptedAttempt: accepted ? accepted.attempt : null,
		finalScore: (accepted ?? last)?.score?.total ?? null,
		reconciliationStatus: (accepted ?? last)?.reconciliation?.status ?? null,
		judgeInvoked: attempts.some((attempt) => attempt.judgeOutput !== null),
		usage,
		costUsd,
		latencyMs: spent.reduce((sum, part) => sum + part.latencyMs, 0),
	};
}

const STATUS_IN_SPANISH: Record<ReconciliationStatus, string> = {
	exact: "solución exacta",
	partial: "solución parcial",
	unsolved: "sin resolver",
	"alternative-complete-solution": "alternativa propuesta y descartada",
	"linguistically-invalid": "con observaciones lingüísticas revisadas",
};

function buildEditorialNotes(record: AttemptRecord): string {
	const reconciliation = record.reconciliation;
	const score = record.score;
	if (!reconciliation || !score) {
		return "Generado por el pipeline editorial.";
	}
	const judged = record.judgeOutput ? ", revisado por el juez editorial" : "";
	return `Solucionador ciego: ${reconciliation.matchedGroups.length} de 4 grupos (${STATUS_IN_SPANISH[reconciliation.status]}). Puntaje editorial ${score.total.toFixed(1)}/100${judged}. Aceptado en la ronda ${record.attempt} de generación.`;
}

function createAttempt(attempt: number, startedAt: Date): AttemptRecord {
	return {
		attempt,
		startedAt: startedAt.toISOString(),
		finishedAt: startedAt.toISOString(),
		architect: null,
		candidate: null,
		validation: null,
		boardSeed: null,
		board: null,
		solver: null,
		solverOutput: null,
		reconciliation: null,
		judge: null,
		judgeOutput: null,
		score: null,
		decision: "provider-error",
		rejectionReasons: [],
		feedback: null,
		usage: EMPTY_USAGE,
		costUsd: 0,
		latencyMs: 0,
	};
}

function recordCall(
	record: AttemptRecord,
	meta: Pick<CallMeta, "usage" | "costUsd" | "latencyMs">,
): void {
	record.usage = addUsage(record.usage, meta.usage);
	record.costUsd = addCost(record.costUsd, meta.costUsd);
	record.latencyMs += meta.latencyMs;
}

/** The day a puzzle is made for, and what earlier puzzles use that it must not repeat. */
export interface PuzzlePlan {
	date: string;
	used: UsedContent;
}

export interface GeneratePuzzleInput {
	id: number;
	/**
	 * The plan as things are now, asked for again during the work: another run
	 * may save a puzzle at any time. Null when the only day allowed is taken.
	 */
	plan: () => Promise<PuzzlePlan | null>;
	runId: string;
	/** Where the puzzle is saved once it is accepted; null in a dry run. */
	output: OutputDirs | null;
}

/**
 * Runs the architect -> validation -> blind solver -> reconciliation ->
 * (judge) -> scoring loop for one puzzle id, with feedback-driven retries up
 * to `config.maxAttempts`, then writes the accepted puzzle's clues: only then,
 * so the solver and the judge never see one. The day is known before the first
 * call; when another run took it meanwhile, the puzzle gets the next one, or
 * goes back to the architect if it repeats what is used there. Such a clash is
 * nobody's mistake, so the first `MAX_CLASHES` cost no attempt. The last look
 * and the save are one step that no other run can come between. Never saves or
 * returns a puzzle that was not accepted or has no clues.
 */
export async function generatePuzzle(
	deps: PipelineDeps,
	input: GeneratePuzzleInput,
): Promise<PuzzleGenerationResult> {
	const { config, prompts, logger } = deps;
	const now = deps.now ?? (() => new Date());
	const attempts: AttemptRecord[] = [];
	const priorAttempts: PriorAttempt[] = [];
	const label = `[${String(input.id).padStart(3, "0")}]`;
	const maxReusedWords = reuseLimit(config);
	let fatal = false;
	let dayTaken = false;
	let clashes = 0;
	let clues: ClueWriting | null = null;
	let clueReasons: string[] = [];

	for (
		let attemptNumber = 1;
		attemptNumber <= config.maxAttempts + Math.min(clashes, MAX_CLASHES) &&
		!fatal &&
		!dayTaken;
		attemptNumber += 1
	) {
		const plan = await input.plan();
		if (!plan) {
			dayTaken = true;
			break;
		}
		const record = createAttempt(attemptNumber, now());
		attempts.push(record);
		const finish = (): void => {
			record.finishedAt = now().toISOString();
		};

		const architectCall = await callProvider(
			deps,
			buildArchitectRequest({
				role: config.roles.architect,
				prompt: prompts.architect,
				difficultyPrompt: prompts.difficulty,
				tilesPrompt: prompts.tiles,
				subjectPrompt: prompts.subject,
				commission: config.commission,
				used: plan.used,
				maxReusedWords,
				worlds: startingWorlds(config, plan.date),
				priorAttempts,
				output: config.output,
				misdirection: config.scoring.misdirection,
			}),
			prompts.architect,
		);
		record.architect = architectCall.meta;
		recordCall(record, architectCall.meta);
		if (!architectCall.ok) {
			record.rejectionReasons = [architectCall.error.message];
			if (architectCall.outputError) {
				record.decision = "invalid-output";
				record.feedback = buildOutputErrorFeedback(architectCall.outputError);
				priorAttempts.push({ candidate: null, feedback: record.feedback });
			} else {
				record.decision = "provider-error";
				fatal = !architectCall.error.retryable;
			}
			logger.warn(
				`${label} attempt ${attemptNumber}: architect failed (${architectCall.error.message})`,
			);
			finish();
			continue;
		}

		const candidate: ArchitectOutput = dropEmptyDecoys(
			canonicalizeCandidate(architectCall.output, config.output.tiles),
			config.scoring.misdirection,
		);
		record.candidate = candidate;
		const rejectByRule = (validation: ValidationResult): void => {
			record.validation = validation;
			record.decision = "rejected-structural";
			record.rejectionReasons = validation.issues.map(
				(issue) => `[${issue.code}] ${issue.message}`,
			);
			record.feedback = buildStructuralFeedback(validation);
			priorAttempts.push({ candidate, feedback: record.feedback });
			logger.warn(
				`${label} attempt ${attemptNumber}: rejected by validation\n  ${record.rejectionReasons.join("\n  ")}`,
			);
			finish();
		};
		const stopWithoutDay = (): void => {
			dayTaken = true;
			const message = `Another run filled ${plan.date} meanwhile.`;
			rejectByRule({ ok: false, issues: [{ code: "day-taken", message }] });
		};
		const validateAgainst = (used: UsedContent): ValidationResult =>
			validateStructure(candidate, {
				tiles: config.output.tiles,
				repeats: { used, maxReusedWords },
			});
		// The architect takes minutes: another run may have saved a puzzle since.
		const current = await input.plan();
		if (!current) {
			stopWithoutDay();
			continue;
		}
		const validation = validateAgainst(current.used);
		record.validation = validation;
		if (!validation.ok) {
			if (validateAgainst(plan.used).ok) {
				clashes += 1;
			}
			rejectByRule(validation);
			continue;
		}

		const groups = sortGroups(candidate.groups);
		const boardSeed = `${config.shuffleSeedSalt}:${input.id}:${attemptNumber}`;
		const board = shuffleBoard(groups, boardSeed);
		record.boardSeed = boardSeed;
		record.board = board;

		const solverCall = await callProvider(
			deps,
			buildSolverRequest({
				role: config.roles.solver,
				prompt: prompts.solver,
				board,
				tiles: config.output.tiles,
				theme: config.commission?.theme?.name ?? null,
			}),
			prompts.solver,
		);
		record.solver = solverCall.meta;
		recordCall(record, solverCall.meta);
		if (!solverCall.ok) {
			record.rejectionReasons = [solverCall.error.message];
			record.decision = solverCall.outputError
				? "invalid-output"
				: "provider-error";
			fatal =
				solverCall.requestError !== null && !solverCall.requestError.retryable;
			if (!fatal) {
				record.feedback = buildEvaluationUnavailableFeedback(
					solverCall.error.message,
				);
				priorAttempts.push({ candidate, feedback: record.feedback });
			}
			logger.warn(
				`${label} attempt ${attemptNumber}: solver failed (${solverCall.error.message})`,
			);
			finish();
			continue;
		}
		record.solverOutput = solverCall.output;
		const reconciliation = reconcile(groups, board, solverCall.output, {
			tier: config.output.difficulty,
		});
		record.reconciliation = reconciliation;
		for (const warning of reconciliation.warnings) {
			logger.warn(`${label} attempt ${attemptNumber}: ${warning}`);
		}

		if (shouldInvokeJudge(config.roles.judge.mode, reconciliation)) {
			const judgeCall = await callProvider(
				deps,
				buildJudgeRequest({
					role: config.roles.judge,
					prompt: prompts.judge,
					tier: config.output.difficulty,
					audience: config.output.audience,
					difficultyPrompt: prompts.difficulty,
					tilesPrompt: prompts.tiles,
					subjectPrompt: prompts.subject,
					commission: config.commission,
					candidate: { ...candidate, groups },
					board,
					solver: solverCall.output,
					reconciliation,
				}),
				prompts.judge,
			);
			record.judge = judgeCall.meta;
			recordCall(record, judgeCall.meta);
			if (judgeCall.ok) {
				record.judgeOutput = judgeCall.output;
			} else if (judgeCall.requestError && !judgeCall.requestError.retryable) {
				fatal = true;
				record.decision = "provider-error";
				record.rejectionReasons = [judgeCall.error.message];
				logger.warn(
					`${label} attempt ${attemptNumber}: judge failed fatally (${judgeCall.error.message})`,
				);
				finish();
				continue;
			} else if (config.output.audience) {
				// Nobody else looks for words that the players may not know.
				record.decision = judgeCall.outputError
					? "invalid-output"
					: "provider-error";
				record.rejectionReasons = [judgeCall.error.message];
				record.feedback = buildEvaluationUnavailableFeedback(
					judgeCall.error.message,
				);
				priorAttempts.push({ candidate, feedback: record.feedback });
				logger.warn(
					`${label} attempt ${attemptNumber}: judge failed (${judgeCall.error.message}); a kids puzzle needs its verdict`,
				);
				finish();
				continue;
			} else {
				logger.warn(
					`${label} attempt ${attemptNumber}: judge unavailable (${judgeCall.error.message}); scoring heuristically`,
				);
			}
		}

		const score = scoreCandidate({
			candidate: { ...candidate, groups },
			reconciliation,
			solver: solverCall.output,
			judge: record.judgeOutput,
			config: config.scoring,
		});
		record.score = score;

		if (score.accepted) {
			record.decision = "accepted";
			finish();
			logger.info(
				`${label} attempt ${attemptNumber}: solver ${reconciliation.status}, score ${score.total.toFixed(1)} -> accepted`,
			);
			const puzzle: Puzzle = {
				id: input.id,
				language: config.output.language,
				...(config.output.audience ? { audience: config.output.audience } : {}),
				difficulty: config.output.difficulty,
				tiles: config.output.tiles,
				...(config.commission?.theme
					? { theme: config.commission.theme.id }
					: {}),
				words: board,
				groups,
				...(config.output.tiles === "pictogram"
					? { labels: labelMap(candidate.labels ?? []) }
					: {}),
				misdirections: candidate.misdirections,
				validation: {
					uniqueWords: BOARD_SIZE,
					alternativeCompleteSolutionsFound: 0,
					confidence: Math.round(score.total) / 100,
					editorialNotes: buildEditorialNotes(record),
				},
			};
			const written = await writeClues(
				deps,
				puzzle,
				groups.map(({ difficulty }) => ({ difficulty })),
				config.commission?.theme?.name ?? null,
			);
			clues = written.writing;
			if (!written.ok) {
				fatal = written.fatal;
				clueReasons = written.reasons.map((reason) => `clues: ${reason}`);
				break;
			}
			puzzle.groups = groups.map((group) =>
				withClue(group, written.clues.get(group.difficulty) as string),
			);
			const meta: PuzzleGenerationMeta = {
				id: input.id,
				createdAt: now().toISOString(),
				runId: input.runId,
				pipelineVersion: PIPELINE_VERSION,
				config: snapshotConfig(config, prompts),
				summary: summarizeAttempts(attempts, clues),
				attempts,
				clues,
			};
			const { output } = input;
			/** The puzzle where it belongs, or what another run's new puzzle has against it; null when its day is gone. */
			const settle = async (): Promise<
				PuzzleGenerationResult | ValidationIssue[] | null
			> => {
				const final = await input.plan();
				if (!final) {
					return null;
				}
				const late = repeatIssues(candidate, final.used, maxReusedWords);
				if (late.length > 0) {
					return late;
				}
				puzzle.date = final.date;
				const accepted = { puzzle, meta };
				const saved = output && (await saveAcceptedPuzzle(output, accepted));
				return {
					ok: true,
					id: saved?.puzzle.id ?? input.id,
					puzzle: saved?.puzzle ?? puzzle,
					meta: saved?.meta ?? meta,
					files: saved,
				};
			};
			const settled = output
				? await withSaveLock(config.stagingDir, settle)
				: await settle();
			if (settled && !Array.isArray(settled)) {
				return settled;
			}
			// These clues go with the attempt; the next one writes its own.
			recordCall(record, clues);
			clues = null;
			if (settled) {
				clashes += 1;
				rejectByRule({ ok: false, issues: settled });
			} else {
				stopWithoutDay();
			}
			continue;
		}

		record.decision =
			score.hardRejects.length > 0 ? "rejected-hard" : "rejected-score";
		record.rejectionReasons = [
			...score.hardRejects.map((reject) => `[${reject.code}] ${reject.detail}`),
			...score.belowThreshold,
		];
		record.feedback = buildEditorialFeedback({
			candidate: { ...candidate, groups },
			reconciliation,
			solver: solverCall.output,
			judge: record.judgeOutput,
			score,
			minTotal: config.scoring.acceptance.minTotal,
			misdirection: config.scoring.misdirection,
		});
		priorAttempts.push({ candidate, feedback: record.feedback });
		logger.warn(
			`${label} attempt ${attemptNumber}: solver ${reconciliation.status}, score ${score.total.toFixed(1)} -> ${record.decision}`,
		);
		finish();
	}

	const failure: PuzzleFailure = {
		id: input.id,
		reason: fatal
			? "fatal-provider-error"
			: dayTaken
				? "day-taken"
				: clues
					? "clues-not-written"
					: "max-attempts-exhausted",
		fatal,
		rejectionReasons: [
			...attempts.flatMap((attempt) =>
				attempt.rejectionReasons.map(
					(reason) => `attempt ${attempt.attempt}: ${reason}`,
				),
			),
			...clueReasons,
		],
		summary: summarizeAttempts(attempts, clues),
		attempts,
		clues,
	};
	logger.error(
		`${label} failed after ${attempts.length} attempt(s): ${failure.reason}`,
	);
	return { ok: false, id: input.id, failure };
}
