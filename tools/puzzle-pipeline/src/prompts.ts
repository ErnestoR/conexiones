import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ResolvedConfig } from "./config.js";
import type { DifficultyTier, TileKind } from "./schema/puzzle.js";

export interface LoadedPrompt {
	/** `architect`, `solver`, `judge`, `clues`, `difficulty.<tier>` for a tier addendum, `tiles.<kind>` for a tiles addendum, or `subject`. */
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
	clues: LoadedPrompt;
	/** The addendum for the tier being generated, appended to the architect's system prompt and quoted to the judge. */
	difficulty: LoadedPrompt;
	/** The addendum for pictogram tiles, appended after the tier's and quoted to the judge; null on a text run. */
	tiles: LoadedPrompt | null;
	/** The addendum for a puzzle about one subject, appended last and quoted to the judge; null without `--theme` or `--subject`. */
	subject: LoadedPrompt | null;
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

export function loadTilesPrompt(
	packageDir: string,
	tiles: Exclude<TileKind, "text">,
	version: string,
): LoadedPrompt {
	return loadPrompt(packageDir, `tiles.${tiles}`, version);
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
		clues: loadPrompt(
			config.packageDir,
			"clues",
			config.roles.clues.promptVersion,
		),
		difficulty: loadDifficultyPrompt(
			config.packageDir,
			tier,
			config.tiers[tier].promptVersion,
		),
		tiles:
			config.output.tiles === "pictogram"
				? loadTilesPrompt(
						config.packageDir,
						"pictogram",
						config.tiles.pictogram.promptVersion,
					)
				: null,
		subject: config.commission
			? loadPrompt(config.packageDir, "subject", config.subject.promptVersion)
			: null,
	};
}
