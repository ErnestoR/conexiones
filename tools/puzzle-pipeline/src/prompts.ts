import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ResolvedConfig } from "./config.js";
import type { DifficultyTier, TileKind } from "./schema/puzzle.js";

export interface LoadedPrompt {
	/** `architect`, `solver`, `judge`, `clues`, `difficulty.<tier>` for a tier addendum, `tiles.<kind>` for a tiles addendum, or `subject`; with `.kids` at the end for a kids puzzle, whose level is `difficulty.kids`. */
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
	const { packageDir, output, roles } = config;
	const { audience, difficulty: tier } = output;
	/** An audience has its own version of every prompt but the solver's. */
	const own = (name: string, version: string) =>
		loadPrompt(packageDir, audience ? `${name}.${audience}` : name, version);
	return {
		architect: own("architect", roles.architect.promptVersion),
		solver: loadPrompt(packageDir, "solver", roles.solver.promptVersion),
		judge: own("judge", roles.judge.promptVersion),
		clues: own("clues", roles.clues.promptVersion),
		difficulty: audience
			? own("difficulty", config.audiences[audience].promptVersions.difficulty)
			: loadDifficultyPrompt(
					packageDir,
					tier,
					config.tiers[tier].promptVersion,
				),
		tiles:
			output.tiles === "pictogram"
				? own("tiles.pictogram", config.tiles.pictogram.promptVersion)
				: null,
		subject: config.commission
			? own("subject", config.subject.promptVersion)
			: null,
	};
}
