import type { z } from "zod";

export type ProviderRole = "architect" | "solver" | "judge" | "clues";
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface ProviderMessage {
	role: "user" | "assistant";
	content: string;
}

/** A provider-agnostic request for one structured (schema-constrained) completion. */
export interface StructuredRequest<T> {
	role: ProviderRole;
	model: string;
	effort: Effort;
	maxTokens: number;
	system: string;
	messages: ProviderMessage[];
	schema: z.ZodType<T>;
	schemaName: string;
}

export interface TokenUsage {
	inputTokens: number;
	outputTokens: number;
	cacheReadInputTokens: number;
	cacheCreationInputTokens: number;
}

export const EMPTY_USAGE: TokenUsage = {
	inputTokens: 0,
	outputTokens: 0,
	cacheReadInputTokens: 0,
	cacheCreationInputTokens: 0,
};

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
	return {
		inputTokens: a.inputTokens + b.inputTokens,
		outputTokens: a.outputTokens + b.outputTokens,
		cacheReadInputTokens: a.cacheReadInputTokens + b.cacheReadInputTokens,
		cacheCreationInputTokens:
			a.cacheCreationInputTokens + b.cacheCreationInputTokens,
	};
}

export interface StructuredCompletion<T> {
	output: T;
	usage: TokenUsage;
	/** Cost the provider itself reported; null when it has none and the pipeline estimates from its pricing table. */
	costUsd: number | null;
	latencyMs: number;
	model: string;
	stopReason: string;
	requestId: string | null;
}

export interface StructuredCompletionProvider {
	complete<T>(request: StructuredRequest<T>): Promise<StructuredCompletion<T>>;
}

export type ProviderOutputErrorKind =
	| "refusal"
	| "max_tokens"
	| "schema_enforcement_failed"
	| "empty"
	| "schema-mismatch"
	| "unexpected-stop";

/** The model answered, but not with usable structured output. Billed; counts as an attempt. */
export class ProviderOutputError extends Error {
	readonly kind: ProviderOutputErrorKind;
	readonly usage: TokenUsage;
	/** Cost the provider reported for the discarded reply; null when it has none. */
	readonly costUsd: number | null;
	readonly latencyMs: number;

	constructor(
		kind: ProviderOutputErrorKind,
		message: string,
		details: {
			usage?: TokenUsage;
			costUsd?: number | null;
			latencyMs?: number;
		} = {},
	) {
		super(message);
		this.name = "ProviderOutputError";
		this.kind = kind;
		this.usage = details.usage ?? EMPTY_USAGE;
		this.costUsd = details.costUsd ?? null;
		this.latencyMs = details.latencyMs ?? 0;
	}
}

/** The request itself failed (network, auth, rate limit, server error). */
export class ProviderRequestError extends Error {
	readonly status: number | null;
	readonly retryable: boolean;

	constructor(
		message: string,
		details: { status?: number | null; retryable: boolean; cause?: unknown },
	) {
		super(
			message,
			details.cause === undefined ? undefined : { cause: details.cause },
		);
		this.name = "ProviderRequestError";
		this.status = details.status ?? null;
		this.retryable = details.retryable;
	}
}
