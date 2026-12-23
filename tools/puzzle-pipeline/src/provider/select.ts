import type { ProviderName, ResolvedProviderName } from "../config.js";
import { createAnthropicProvider } from "./anthropic.js";
import { createClaudeCodeProvider } from "./claudeCode.js";
import type { StructuredCompletionProvider } from "./types.js";

/** `auto` means the SDK when a key is present and the local Claude Code login otherwise. */
export function resolveProviderName(
	configured: ProviderName,
	env: NodeJS.ProcessEnv,
): ResolvedProviderName {
	if (configured !== "auto") {
		return configured;
	}
	return env.ANTHROPIC_API_KEY?.trim() ? "anthropic-sdk" : "claude-code";
}

export function describeProvider(name: ResolvedProviderName): string {
	return name === "anthropic-sdk"
		? "anthropic-sdk (Anthropic SDK, ANTHROPIC_API_KEY)"
		: "claude-code (local Claude Code login through `claude -p`)";
}

export function createProvider(
	name: ResolvedProviderName,
): StructuredCompletionProvider {
	return name === "anthropic-sdk"
		? createAnthropicProvider()
		: createClaudeCodeProvider();
}
