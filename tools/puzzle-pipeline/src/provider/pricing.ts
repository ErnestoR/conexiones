import type { TokenUsage } from "./types.js";

export interface ModelPricing {
	inputPerMTok: number;
	outputPerMTok: number;
	cacheReadPerMTok: number;
	cacheWritePerMTok: number;
}

export type PricingTable = Record<string, ModelPricing>;

/** Estimated USD cost of one completion; null when the model is not in the table. */
export function estimateCostUsd(
	usage: TokenUsage,
	pricing: ModelPricing | undefined,
): number | null {
	if (!pricing) {
		return null;
	}
	const perToken = 1 / 1_000_000;
	const cost =
		usage.inputTokens * pricing.inputPerMTok * perToken +
		usage.outputTokens * pricing.outputPerMTok * perToken +
		usage.cacheReadInputTokens * pricing.cacheReadPerMTok * perToken +
		usage.cacheCreationInputTokens * pricing.cacheWritePerMTok * perToken;
	return Math.round(cost * 1_000_000) / 1_000_000;
}

export function addCost(a: number | null, b: number | null): number | null {
	if (a === null || b === null) {
		return null;
	}
	return Math.round((a + b) * 1_000_000) / 1_000_000;
}

export function formatUsd(value: number | null): string {
	return value === null ? "n/a" : `$${value.toFixed(4)}`;
}
