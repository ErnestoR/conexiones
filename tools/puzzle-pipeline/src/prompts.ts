import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ResolvedConfig } from "./config.js";
import type { ProviderRole } from "./provider/types.js";

export interface LoadedPrompt {
	role: ProviderRole;
	version: string;
	text: string;
	sha256: string;
	path: string;
}

export interface PromptSet {
	architect: LoadedPrompt;
	solver: LoadedPrompt;
	judge: LoadedPrompt;
}

/** Prompts live in `prompts/<role>.<version>.md` and are versioned independently. */
export function loadPrompt(
	packageDir: string,
	role: ProviderRole,
	version: string,
): LoadedPrompt {
	const promptPath = path.join(packageDir, "prompts", `${role}.${version}.md`);
	const text = readFileSync(promptPath, "utf8").trim();
	return {
		role,
		version,
		text,
		sha256: createHash("sha256").update(text).digest("hex"),
		path: promptPath,
	};
}

export function loadPrompts(config: ResolvedConfig): PromptSet {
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
	};
}
