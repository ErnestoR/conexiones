import Anthropic, {
	APIConnectionError,
	APIError,
	AuthenticationError,
	CredentialsError,
	RateLimitError,
} from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import {
	ProviderOutputError,
	type ProviderOutputErrorKind,
	ProviderRequestError,
	type StructuredCompletion,
	type StructuredCompletionProvider,
	type StructuredRequest,
	type TokenUsage,
} from "./types.js";

export interface AnthropicProviderOptions {
	client?: Anthropic;
}

function toTokenUsage(usage: Anthropic.Usage): TokenUsage {
	return {
		inputTokens: usage.input_tokens,
		outputTokens: usage.output_tokens,
		cacheReadInputTokens: usage.cache_read_input_tokens ?? 0,
		cacheCreationInputTokens: usage.cache_creation_input_tokens ?? 0,
	};
}

const RETRYABLE_STATUSES = new Set([408, 409, 429, 500, 502, 503, 504, 529]);

function toRequestError(error: unknown): ProviderRequestError {
	if (error instanceof CredentialsError) {
		return new ProviderRequestError(
			"No Anthropic credentials found. Set ANTHROPIC_API_KEY (shell or a gitignored .env) or sign in with `ant auth login`.",
			{ status: null, retryable: false, cause: error },
		);
	}
	if (error instanceof AuthenticationError) {
		return new ProviderRequestError(
			"Anthropic rejected the API key (401). Check ANTHROPIC_API_KEY.",
			{
				status: error.status,
				retryable: false,
				cause: error,
			},
		);
	}
	if (error instanceof RateLimitError) {
		return new ProviderRequestError(
			`Rate limited by Anthropic (429): ${error.message}`,
			{
				status: error.status,
				retryable: true,
				cause: error,
			},
		);
	}
	if (error instanceof APIConnectionError) {
		return new ProviderRequestError(
			`Connection to Anthropic failed: ${error.message}`,
			{
				status: null,
				retryable: true,
				cause: error,
			},
		);
	}
	if (error instanceof APIError) {
		const status = typeof error.status === "number" ? error.status : null;
		return new ProviderRequestError(
			`Anthropic API error${status === null ? "" : ` ${status}`}: ${error.message}`,
			{
				status,
				retryable: status !== null && RETRYABLE_STATUSES.has(status),
				cause: error,
			},
		);
	}
	const message = error instanceof Error ? error.message : String(error);
	return new ProviderRequestError(`Unexpected provider failure: ${message}`, {
		status: null,
		retryable: false,
		cause: error,
	});
}

function stopReasonToKind(
	stopReason: Anthropic.StopReason | null,
): ProviderOutputErrorKind {
	switch (stopReason) {
		case "refusal":
			return "refusal";
		case "max_tokens":
			return "max_tokens";
		case "schema_enforcement_failed":
			return "schema_enforcement_failed";
		default:
			return "unexpected-stop";
	}
}

/**
 * Structured completions through the official Anthropic SDK.
 *
 * - `messages.parse` + `zodOutputFormat` enforce the JSON schema server-side and
 *   validate the reply client-side.
 * - Thinking is adaptive by default on current models; depth is controlled
 *   with `output_config.effort`, which is always set explicitly.
 * - The system prompt carries a cache breakpoint so repeated attempts in a
 *   batch reuse the cached prefix.
 */
export function createAnthropicProvider(
	options: AnthropicProviderOptions = {},
): StructuredCompletionProvider {
	const client = options.client ?? new Anthropic();

	async function complete<T>(
		request: StructuredRequest<T>,
	): Promise<StructuredCompletion<T>> {
		const startedAt = performance.now();
		let response: Awaited<ReturnType<typeof client.messages.parse>>;
		try {
			response = await client.messages.parse({
				model: request.model,
				max_tokens: request.maxTokens,
				system: [
					{
						type: "text",
						text: request.system,
						cache_control: { type: "ephemeral" },
					},
				],
				messages: request.messages.map((message) => ({
					role: message.role,
					content: message.content,
				})),
				output_config: {
					effort: request.effort,
					format: zodOutputFormat(request.schema),
				},
			});
		} catch (error) {
			if (error instanceof APIError || error instanceof CredentialsError) {
				throw toRequestError(error);
			}
			// parse() throws a non-API error when the JSON is cut short or fails schema validation.
			const message = error instanceof Error ? error.message : String(error);
			throw new ProviderOutputError(
				"schema-mismatch",
				`Structured output could not be parsed: ${message}`,
				{
					latencyMs: Math.round(performance.now() - startedAt),
				},
			);
		}

		const latencyMs = Math.round(performance.now() - startedAt);
		const usage = toTokenUsage(response.usage);

		if (response.stop_reason !== "end_turn") {
			const kind = stopReasonToKind(response.stop_reason);
			const detail =
				response.stop_reason === "refusal" && response.stop_details
					? ` (${response.stop_details.category ?? "unspecified"}: ${response.stop_details.explanation ?? ""})`
					: "";
			throw new ProviderOutputError(
				kind,
				`Model stopped with "${response.stop_reason}"${detail}; output discarded.`,
				{
					usage,
					latencyMs,
				},
			);
		}
		const parsed = response.parsed_output;
		if (parsed === null || parsed === undefined) {
			throw new ProviderOutputError(
				"empty",
				"Model returned no structured content.",
				{ usage, latencyMs },
			);
		}

		return {
			output: parsed as T,
			usage,
			costUsd: null,
			latencyMs,
			model: response.model,
			stopReason: response.stop_reason,
			requestId: response._request_id ?? null,
		};
	}

	return { complete };
}
