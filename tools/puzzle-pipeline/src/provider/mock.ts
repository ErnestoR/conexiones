import { DIFFICULTIES } from "../schema/puzzle.js";
import {
	ProviderOutputError,
	type ProviderRole,
	type StructuredCompletion,
	type StructuredCompletionProvider,
	type StructuredRequest,
	type TokenUsage,
} from "./types.js";

export type MockResponse =
	| { output: unknown }
	| { throws: Error }
	| ((
			request: StructuredRequest<unknown>,
			callIndex: number,
	  ) => { output: unknown } | { throws: Error });

export interface MockProviderOptions {
	architect?: MockResponse[];
	solver?: MockResponse[];
	judge?: MockResponse[];
	/** Left out, every group gets the same harmless clue. */
	clues?: MockResponse[];
	/** When a role's queue runs out, reuse its last entry instead of failing. */
	repeatLast?: boolean;
	usage?: TokenUsage;
	latencyMs?: number;
	model?: string;
}

export interface MockProvider extends StructuredCompletionProvider {
	calls: StructuredRequest<unknown>[];
	callsFor(role: ProviderRole): StructuredRequest<unknown>[];
}

const DEFAULT_CLUES: MockResponse = {
	output: {
		clues: DIFFICULTIES.map((difficulty) => ({
			difficulty,
			clue: "Míralas otra vez con calma.",
		})),
	},
};

const DEFAULT_USAGE: TokenUsage = {
	inputTokens: 1000,
	outputTokens: 500,
	cacheReadInputTokens: 0,
	cacheCreationInputTokens: 0,
};

/**
 * Scripted provider for tests and `--mock` runs. Every scripted output is
 * validated against the request schema, so a malformed script exercises the
 * same `ProviderOutputError` path as a malformed model reply.
 */
export function createMockProvider(
	options: MockProviderOptions = {},
): MockProvider {
	const queues: Record<ProviderRole, MockResponse[]> = {
		architect: [...(options.architect ?? [])],
		solver: [...(options.solver ?? [])],
		judge: [...(options.judge ?? [])],
		clues: [...(options.clues ?? [DEFAULT_CLUES])],
	};
	const cursors: Record<ProviderRole, number> = {
		architect: 0,
		solver: 0,
		judge: 0,
		clues: 0,
	};
	const calls: StructuredRequest<unknown>[] = [];

	async function complete<T>(
		request: StructuredRequest<T>,
	): Promise<StructuredCompletion<T>> {
		calls.push(request as StructuredRequest<unknown>);
		const queue = queues[request.role];
		const callIndex = cursors[request.role];
		let index = callIndex;
		if (index >= queue.length) {
			const repeats =
				options.repeatLast || (request.role === "clues" && !options.clues);
			if (repeats && queue.length > 0) {
				index = queue.length - 1;
			} else {
				throw new Error(
					`Mock provider has no scripted response for role "${request.role}" (call ${index + 1}).`,
				);
			}
		}
		cursors[request.role] += 1;
		const entry = queue[index];
		if (entry === undefined) {
			throw new Error(`Mock provider script for "${request.role}" is empty.`);
		}
		const resolved =
			typeof entry === "function"
				? entry(request as StructuredRequest<unknown>, callIndex)
				: entry;
		if ("throws" in resolved) {
			throw resolved.throws;
		}
		const parsed = request.schema.safeParse(resolved.output);
		if (!parsed.success) {
			throw new ProviderOutputError(
				"schema-mismatch",
				`Mock output does not match schema: ${parsed.error.message}`,
				{
					usage: options.usage ?? DEFAULT_USAGE,
					latencyMs: options.latencyMs ?? 1,
				},
			);
		}
		return {
			output: parsed.data,
			usage: options.usage ?? DEFAULT_USAGE,
			costUsd: null,
			latencyMs: options.latencyMs ?? 1,
			model: options.model ?? "mock-model",
			stopReason: "end_turn",
			requestId: null,
		};
	}

	return {
		complete,
		calls,
		callsFor(role) {
			return calls.filter((call) => call.role === role);
		},
	};
}
