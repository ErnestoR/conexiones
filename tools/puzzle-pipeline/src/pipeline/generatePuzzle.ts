import type { ResolvedConfig } from "../config.js";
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
import type { LoadedPrompt, PromptSet } from "../prompts.js";
import { addCost, estimateCostUsd } from "../provider/pricing.js";
import {
	addUsage,
	EMPTY_USAGE,
	ProviderOutputError,
	ProviderRequestError,
	type StructuredCompletionProvider,
	type StructuredRequest,
} from "../provider/types.js";
import {
	type ArchitectOutput,
	BOARD_SIZE,
	DIFFICULTY_RANK,
	type Group,
	type Label,
	type Puzzle,
} from "../schema/puzzle.js";
import { shuffleBoard } from "../shuffle.js";
import { canonicalizeCandidate } from "../validation/canonicalize.js";
import type { PictogramCoverage } from "../validation/pictograms.js";
import type { UsedContent } from "../validation/repeats.js";
import { validateStructure } from "../validation/structural.js";
import type {
	AttemptRecord,
	CallMeta,
	ErrorInfo,
	GenerationConfigSnapshot,
	GenerationSummary,
	PuzzleFailure,
	PuzzleGenerationMeta,
	PuzzleGenerationResult,
} from "./types.js";

export const PIPELINE_VERSION = "1.0.0";

export interface PipelineDeps {
	provider: StructuredCompletionProvider;
	config: ResolvedConfig;
	prompts: PromptSet;
	logger: Logger;
	/** The app's font coverage, required on a pictogram run (see `loadPictogramCoverage`). */
	pictogramCoverage?: PictogramCoverage | null;
	now?: () => Date;
}

type CallOutcome<T> =
	| { ok: true; output: T; meta: CallMeta }
	| {
			ok: false;
			meta: CallMeta;
			error: ErrorInfo;
			requestError: ProviderRequestError | null;
			outputError: ProviderOutputError | null;
	  };

function describeError(error: unknown): ErrorInfo {
	if (error instanceof ProviderRequestError) {
		return {
			name: error.name,
			kind: "provider-request",
			message: error.message,
			status: error.status,
			retryable: error.retryable,
			outputErrorKind: null,
		};
	}
	if (error instanceof ProviderOutputError) {
		return {
			name: error.name,
			kind: "provider-output",
			message: error.message,
			status: null,
			retryable: true,
			outputErrorKind: error.kind,
		};
	}
	return {
		name: error instanceof Error ? error.name : "Error",
		kind: "unknown",
		message: error instanceof Error ? error.message : String(error),
		status: null,
		retryable: false,
		outputErrorKind: null,
	};
}

async function callProvider<T>(
	deps: PipelineDeps,
	request: StructuredRequest<T>,
	prompt: LoadedPrompt,
): Promise<CallOutcome<T>> {
	const pricing = deps.config.pricing;
	const base = {
		role: request.role,
		requestedModel: request.model,
		promptVersion: prompt.version,
		promptSha256: prompt.sha256,
		effort: request.effort,
		maxTokens: request.maxTokens,
		messageCount: request.messages.length,
	};
	try {
		const completion = await deps.provider.complete(request);
		const meta: CallMeta = {
			...base,
			servedModel: completion.model,
			usage: completion.usage,
			costUsd:
				completion.costUsd ??
				estimateCostUsd(
					completion.usage,
					pricing[completion.model] ?? pricing[request.model],
				),
			latencyMs: completion.latencyMs,
			requestId: completion.requestId,
			stopReason: completion.stopReason,
			error: null,
		};
		return { ok: true, output: completion.output, meta };
	} catch (error) {
		const info = describeError(error);
		const usage =
			error instanceof ProviderOutputError ? error.usage : EMPTY_USAGE;
		const latencyMs =
			error instanceof ProviderOutputError ? error.latencyMs : 0;
		const reportedCost =
			error instanceof ProviderOutputError ? error.costUsd : null;
		const meta: CallMeta = {
			...base,
			servedModel: null,
			usage,
			costUsd: reportedCost ?? estimateCostUsd(usage, pricing[request.model]),
			latencyMs,
			requestId: null,
			stopReason: null,
			error: info,
		};
		return {
			ok: false,
			meta,
			error: info,
			requestError: error instanceof ProviderRequestError ? error : null,
			outputError: error instanceof ProviderOutputError ? error : null,
		};
	}
}

/** The architect's label list as the map the puzzle file keeps, keyed by glyph. */
function labelMap(labels: readonly Label[]): Record<string, string> {
	return Object.fromEntries(labels.map(({ glyph, label }) => [glyph, label]));
}

function sortGroups(groups: readonly Group[]): Group[] {
	return [...groups].sort(
		(a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty],
	);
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
		},
		promptVersions: {
			architect: config.roles.architect.promptVersion,
			solver: config.roles.solver.promptVersion,
			judge: config.roles.judge.promptVersion,
		},
		effort: {
			architect: config.roles.architect.effort,
			solver: config.roles.solver.effort,
			judge: config.roles.judge.effort,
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
						date: config.commission.date,
						promptVersion: prompts.subject.version,
						promptSha256: prompts.subject.sha256,
					}
				: null,
		scoring: config.scoring,
		shuffleSeedSalt: config.shuffleSeedSalt,
	};
}

export function summarizeAttempts(
	attempts: readonly AttemptRecord[],
): GenerationSummary {
	const accepted =
		attempts.find((attempt) => attempt.decision === "accepted") ?? null;
	const last = attempts[attempts.length - 1] ?? null;
	const usage = attempts.reduce(
		(sum, attempt) => addUsage(sum, attempt.usage),
		EMPTY_USAGE,
	);
	const costUsd = attempts.reduce<number | null>(
		(sum, attempt) => addCost(sum, attempt.costUsd),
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
		latencyMs: attempts.reduce((sum, attempt) => sum + attempt.latencyMs, 0),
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

function recordCall(record: AttemptRecord, meta: CallMeta): void {
	record.usage = addUsage(record.usage, meta.usage);
	record.costUsd = addCost(record.costUsd, meta.costUsd);
	record.latencyMs += meta.latencyMs;
}

export interface GeneratePuzzleInput {
	id: number;
	/** What earlier puzzles use, for the architect and the repeat check. */
	used: UsedContent;
	runId: string;
}

/**
 * Runs the architect -> validation -> blind solver -> reconciliation ->
 * (judge) -> scoring loop for one puzzle id, with feedback-driven retries up
 * to `config.maxAttempts`. Never returns a puzzle that was not accepted.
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
	let fatal = false;

	for (
		let attemptNumber = 1;
		attemptNumber <= config.maxAttempts && !fatal;
		attemptNumber += 1
	) {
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
				used: input.used,
				maxReusedWords: config.validation.maxReusedWords,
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

		const candidate: ArchitectOutput = canonicalizeCandidate(
			architectCall.output,
			config.output.tiles,
		);
		record.candidate = candidate;
		const validation = validateStructure(candidate, {
			accentVariants: config.validation.accentVariants,
			tiles: config.output.tiles,
			repeats: {
				used: input.used,
				maxReusedWords: config.validation.maxReusedWords,
			},
			...(deps.pictogramCoverage
				? { pictogramCoverage: deps.pictogramCoverage }
				: {}),
		});
		record.validation = validation;
		if (!validation.ok) {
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
				difficulty: config.output.difficulty,
				tiles: config.output.tiles,
				...(config.commission?.theme
					? { theme: config.commission.theme.id }
					: {}),
				...(config.commission?.date ? { date: config.commission.date } : {}),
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
			const meta: PuzzleGenerationMeta = {
				id: input.id,
				createdAt: now().toISOString(),
				runId: input.runId,
				pipelineVersion: PIPELINE_VERSION,
				config: snapshotConfig(config, prompts),
				summary: summarizeAttempts(attempts),
				attempts,
			};
			return { ok: true, id: input.id, puzzle, meta };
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
		reason: fatal ? "fatal-provider-error" : "max-attempts-exhausted",
		fatal,
		rejectionReasons: attempts.flatMap((attempt) =>
			attempt.rejectionReasons.map(
				(reason) => `attempt ${attempt.attempt}: ${reason}`,
			),
		),
		summary: summarizeAttempts(attempts),
		attempts,
	};
	logger.error(
		`${label} failed after ${attempts.length} attempt(s): ${failure.reason}`,
	);
	return { ok: false, id: input.id, failure };
}
