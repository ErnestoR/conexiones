import os from "node:os";
import type { ResolvedConfig } from "../config.js";
import type { LoadedPrompt } from "../prompts.js";
import { estimateCostUsd } from "../provider/pricing.js";
import {
	EMPTY_USAGE,
	ProviderOutputError,
	ProviderRequestError,
	type StructuredCompletionProvider,
	type StructuredRequest,
} from "../provider/types.js";
import type { CallMeta, ErrorInfo } from "./types.js";

export interface CallDeps {
	provider: StructuredCompletionProvider;
	config: Pick<ResolvedConfig, "pricing">;
}

export type CallOutcome<T> =
	| { ok: true; output: T; meta: CallMeta }
	| {
			ok: false;
			meta: CallMeta;
			error: ErrorInfo;
			requestError: ProviderRequestError | null;
			outputError: ProviderOutputError | null;
	  };

/** What is saved of a failed call. The run log is public, and an error can quote a path of this computer: the home folder, which has the user's name in it, becomes `~`. */
function describeError(error: unknown): ErrorInfo {
	const text = error instanceof Error ? error.message : String(error);
	const message = text.replaceAll(os.homedir(), "~");
	if (error instanceof ProviderRequestError) {
		return {
			name: error.name,
			kind: "provider-request",
			message,
			status: error.status,
			retryable: error.retryable,
			outputErrorKind: null,
		};
	}
	if (error instanceof ProviderOutputError) {
		return {
			name: error.name,
			kind: "provider-output",
			message,
			status: null,
			retryable: true,
			outputErrorKind: error.kind,
		};
	}
	return {
		name: error instanceof Error ? error.name : "Error",
		kind: "unknown",
		message,
		status: null,
		retryable: false,
		outputErrorKind: null,
	};
}

/** One model call with everything `CallMeta` records about it. A failure is a value, never an exception. */
export async function callProvider<T>(
	deps: CallDeps,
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
