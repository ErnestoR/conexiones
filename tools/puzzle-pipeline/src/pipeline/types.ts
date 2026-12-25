import type { ScoringConfig } from "../config.js";
import type { ReconciliationResult } from "../evaluation/reconcile.js";
import type { EditorialScore } from "../evaluation/scoring.js";
import type { Effort, ProviderRole, TokenUsage } from "../provider/types.js";
import type { ClueOutput } from "../schema/clues.js";
import type { JudgeOutput } from "../schema/judge.js";
import type {
	ArchitectOutput,
	Audience,
	Difficulty,
	DifficultyTier,
	Puzzle,
	TileKind,
} from "../schema/puzzle.js";
import type { SolverOutput } from "../schema/solver.js";
import type { ValidationResult } from "../validation/structural.js";

export interface ErrorInfo {
	name: string;
	kind: "provider-request" | "provider-output" | "unknown";
	message: string;
	status: number | null;
	retryable: boolean;
	outputErrorKind: string | null;
}

/** Everything needed to replay or audit one LLM call. */
export interface CallMeta {
	role: ProviderRole;
	requestedModel: string;
	servedModel: string | null;
	promptVersion: string;
	promptSha256: string;
	effort: Effort;
	maxTokens: number;
	messageCount: number;
	usage: TokenUsage;
	costUsd: number | null;
	latencyMs: number;
	requestId: string | null;
	stopReason: string | null;
	error: ErrorInfo | null;
}

/** A clue the rules in the app's `src/data/clues.ts` turned down, and why. */
export interface RejectedClue {
	difficulty: Difficulty;
	clue: string;
	issues: string[];
}

/** One call to the clue writer: what it answered and what was wrong with it. */
export interface ClueRound {
	call: CallMeta;
	clues: ClueOutput["clues"];
	rejected: RejectedClue[];
}

/** Everything it took to write a puzzle's clues. */
export interface ClueWriting {
	rounds: ClueRound[];
	usage: TokenUsage;
	costUsd: number | null;
	latencyMs: number;
}

export type AttemptDecision =
	| "accepted"
	| "rejected-structural"
	| "rejected-hard"
	| "rejected-score"
	| "invalid-output"
	| "provider-error";

export interface AttemptRecord {
	attempt: number;
	startedAt: string;
	finishedAt: string;
	architect: CallMeta | null;
	candidate: ArchitectOutput | null;
	validation: ValidationResult | null;
	boardSeed: string | null;
	board: string[] | null;
	solver: CallMeta | null;
	solverOutput: SolverOutput | null;
	reconciliation: ReconciliationResult | null;
	judge: CallMeta | null;
	judgeOutput: JudgeOutput | null;
	score: EditorialScore | null;
	decision: AttemptDecision;
	rejectionReasons: string[];
	feedback: string | null;
	usage: TokenUsage;
	costUsd: number | null;
	latencyMs: number;
}

export interface GenerationSummary {
	attemptsUsed: number;
	acceptedAttempt: number | null;
	finalScore: number | null;
	reconciliationStatus: string | null;
	judgeInvoked: boolean;
	usage: TokenUsage;
	costUsd: number | null;
	latencyMs: number;
}

export interface GenerationConfigSnapshot {
	/** Resolved provider that answered the calls: `anthropic-sdk` or `claude-code`. */
	provider: string;
	models: Record<ProviderRole, string>;
	promptVersions: Record<ProviderRole, string>;
	effort: Record<ProviderRole, Effort>;
	judgeMode: string;
	maxAttempts: number;
	/** Tier the puzzle was commissioned at and the addendum appended to the architect's system prompt. */
	difficulty: {
		tier: DifficultyTier;
		promptVersion: string;
		promptSha256: string;
	};
	/** What the tiles show and, on a pictogram run, the addendum appended after the tier's. */
	tiles: {
		kind: TileKind;
		promptVersion: string | null;
		promptSha256: string | null;
	};
	/** What the puzzle was commissioned about and the addendum appended last; null when it could be about anything. */
	subject: {
		text: string;
		theme: string | null;
		promptVersion: string;
		promptSha256: string;
	} | null;
	/** The tier's effective scoring (base merged with `tiers.<tier>.scoring`). */
	scoring: ScoringConfig;
	shuffleSeedSalt: string;
	/** Whom the puzzle is for; absent on an ordinary one. `difficulty.promptVersion` is then the one of its level. */
	audience?: Audience;
}

/** `generation/NNN.meta.json`: all editorial metadata for one published puzzle. */
export interface PuzzleGenerationMeta {
	id: number;
	createdAt: string;
	runId: string;
	pipelineVersion: string;
	config: GenerationConfigSnapshot;
	summary: GenerationSummary;
	attempts: AttemptRecord[];
	/** The calls that wrote the clues, after the last attempt was accepted. */
	clues: ClueWriting;
}

export interface PuzzleFailure {
	id: number;
	reason:
		| "max-attempts-exhausted"
		| "clues-not-written"
		| "day-taken"
		| "fatal-provider-error";
	fatal: boolean;
	rejectionReasons: string[];
	summary: GenerationSummary;
	attempts: AttemptRecord[];
	/** Null unless a puzzle was accepted and its clues failed. */
	clues: ClueWriting | null;
}

export type PuzzleGenerationResult =
	| {
			ok: true;
			id: number;
			puzzle: Puzzle;
			meta: PuzzleGenerationMeta;
			/** Null in a dry run. */
			files: { puzzlePath: string; metaPath: string } | null;
	  }
	| { ok: false; id: number; failure: PuzzleFailure };

export interface RunResultLine {
	id: number;
	ok: boolean;
	/** The day the puzzle was given; null when it failed. */
	date: string | null;
	attempts: number;
	score: number | null;
	status: string | null;
	costUsd: number | null;
	/** Both from the repo root (see `repoPath`). */
	puzzlePath: string | null;
	metaPath: string | null;
	rejectionReasons: string[];
}

/** `generation/runs/<runId>.json`: one file per `pnpm generate` invocation. */
export interface RunLog {
	runId: string;
	pipelineVersion: string;
	startedAt: string;
	finishedAt: string;
	dryRun: boolean;
	mock: boolean;
	config: GenerationConfigSnapshot & { batchSize: number };
	context: { existingPuzzleCount: number; startingId: number };
	results: RunResultLine[];
	failures: PuzzleFailure[];
	totals: {
		accepted: number;
		failed: number;
		usage: TokenUsage;
		costUsd: number | null;
		latencyMs: number;
	};
}

/** `generation/runs/<runId>.json` of a `pnpm write-clues` that made at least one call. */
export interface ClueRunLog {
	runId: string;
	startedAt: string;
	finishedAt: string;
	provider: string;
	/** What the editor asked for, on a run that writes one clue again. */
	feedback: { difficulty: Difficulty; feedback: string } | null;
	results: ({
		id: number;
		ok: boolean;
		groups: Difficulty[];
		reasons: string[];
	} & ClueWriting)[];
	totals: {
		/** Clues, not puzzles. */
		written: number;
		failed: number;
		usage: TokenUsage;
		costUsd: number | null;
		latencyMs: number;
	};
}
