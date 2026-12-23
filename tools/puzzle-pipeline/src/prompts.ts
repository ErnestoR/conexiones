import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ResolvedConfig } from "./config.js";
import type { DifficultyTier } from "./schema/puzzle.js";

export interface LoadedPrompt {
	/** `architect`, `solver`, `judge`, or `difficulty.<tier>` for a tier addendum. */
	name: string;
	version: string;
	text: string;
	sha256: string;
	path: string;
}

export interface PromptSet {
	architect: LoadedPrompt;
	solver: LoadedPrompt;
	judge: LoadedPrompt;
	/** The addendum for the tier being generated, appended to the architect's system prompt and quoted to the judge. */
	difficulty: LoadedPrompt;
}

/** Prompts live in `prompts/<name>.<version>.md` and are versioned independently. */
export function loadPrompt(
	packageDir: string,
	name: string,
	version: string,
): LoadedPrompt {
	const promptPath = path.join(packageDir, "prompts", `${name}.${version}.md`);
	const text = readFileSync(promptPath, "utf8").trim();
	return {
		name,
		version,
		text,
		sha256: createHash("sha256").update(text).digest("hex"),
		path: promptPath,
	};
}

export function loadDifficultyPrompt(
	packageDir: string,
	tier: DifficultyTier,
	version: string,
): LoadedPrompt {
	return loadPrompt(packageDir, `difficulty.${tier}`, version);
}

export function loadPrompts(config: ResolvedConfig): PromptSet {
	const tier = config.output.difficulty;
	return {
		architect: loadPrompt(
			config.packageDir,
			"architect",
			config.roles.architect.promptVersion,
		),
		solver: loadPrompt(
			config.packageDir,
			"solver",
			config.roles.solver.promptVersion,
		),
		judge: loadPrompt(
			config.packageDir,
			"judge",
			config.roles.judge.promptVersion,
		),
		difficulty: loadDifficultyPrompt(
			config.packageDir,
			tier,
			config.tiers[tier].promptVersion,
		),
	};
}
