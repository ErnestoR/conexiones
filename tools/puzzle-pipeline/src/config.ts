import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { DimensionScoresSchema } from "./schema/judge.js";

export const PACKAGE_DIR = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
);
export const DEFAULT_CONFIG_PATH = path.join(PACKAGE_DIR, "config.json");

const EffortSchema = z.enum(["low", "medium", "high", "xhigh", "max"]);
export const JudgeModeSchema = z.enum(["always", "on-uncertainty", "never"]);
export type JudgeMode = z.infer<typeof JudgeModeSchema>;

/** Which implementation answers completions; `auto` resolves at startup (see `provider/select.ts`). */
export const ProviderNameSchema = z.enum([
	"anthropic-sdk",
	"claude-code",
	"auto",
]);
export type ProviderName = z.infer<typeof ProviderNameSchema>;
export type ResolvedProviderName = Exclude<ProviderName, "auto">;

const RoleConfigSchema = z.object({
	model: z.string().min(1),
	effort: EffortSchema,
	maxTokens: z.number().int().positive(),
	promptVersion: z.string().min(1),
});
export type RoleConfig = z.infer<typeof RoleConfigSchema>;

const JudgeConfigSchema = RoleConfigSchema.extend({ mode: JudgeModeSchema });
export type JudgeConfig = z.infer<typeof JudgeConfigSchema>;

const ModelPricingSchema = z.object({
	inputPerMTok: z.number().nonnegative(),
	outputPerMTok: z.number().nonnegative(),
	cacheReadPerMTok: z.number().nonnegative(),
	cacheWritePerMTok: z.number().nonnegative(),
});

export const ScoringConfigSchema = z.object({
	weights: DimensionScoresSchema,
	acceptance: z.object({
		minTotal: z.number().min(0).max(100),
		minPerDimension: DimensionScoresSchema.partial(),
	}),
	hardReject: z.object({
		alternativeCompleteSolution: z.boolean(),
		invalidCategory: z.boolean(),
		inconsistentTransformation: z.boolean(),
		/** With the judge disabled, treat the solver's own flags as confirmed. */
		trustSolverFlagsWithoutJudge: z.boolean(),
	}),
});
export type ScoringConfig = z.infer<typeof ScoringConfigSchema>;

export const PipelineConfigSchema = z.object({
	batchSize: z.number().int().positive(),
	maxAttempts: z.number().int().positive(),
	provider: ProviderNameSchema.default("auto"),
	paths: z.object({
		puzzles: z.string().min(1),
		generation: z.string().min(1),
	}),
	output: z.object({
		language: z.string().min(1),
		difficulty: z.string().min(1),
	}),
	validation: z.object({
		accentVariants: z.enum(["reject", "warn"]),
	}),
	roles: z.object({
		architect: RoleConfigSchema,
		solver: RoleConfigSchema,
		judge: JudgeConfigSchema,
	}),
	scoring: ScoringConfigSchema,
	pricing: z.record(z.string(), ModelPricingSchema),
	shuffleSeedSalt: z.string().min(1),
});
export type PipelineConfig = z.infer<typeof PipelineConfigSchema>;

export interface ResolvedConfig extends PipelineConfig {
	packageDir: string;
	configPath: string;
	puzzlesDir: string;
	generationDir: string;
}

export interface ConfigOverrides {
	batchSize?: number;
	maxAttempts?: number;
	provider?: ProviderName;
	model?: string;
	architectModel?: string;
	solverModel?: string;
	judgeModel?: string;
	judgeMode?: JudgeMode;
}

export class ConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ConfigError";
	}
}

/** Pure: validates raw config JSON, applies overrides and resolves paths. */
export function resolveConfig(
	raw: unknown,
	options: {
		packageDir: string;
		configPath: string;
		overrides?: ConfigOverrides;
	},
): ResolvedConfig {
	const parsed = PipelineConfigSchema.safeParse(raw);
	if (!parsed.success) {
		const details = parsed.error.issues
			.map((issue) => `  ${issue.path.join(".") || "(root)"}: ${issue.message}`)
			.join("\n");
		throw new ConfigError(
			`Invalid config at ${options.configPath}:\n${details}`,
		);
	}
	const config = parsed.data;
	const overrides = options.overrides ?? {};
	const roles = {
		architect: {
			...config.roles.architect,
			model:
				overrides.architectModel ??
				overrides.model ??
				config.roles.architect.model,
		},
		solver: {
			...config.roles.solver,
			model:
				overrides.solverModel ?? overrides.model ?? config.roles.solver.model,
		},
		judge: {
			...config.roles.judge,
			model:
				overrides.judgeModel ?? overrides.model ?? config.roles.judge.model,
			mode: overrides.judgeMode ?? config.roles.judge.mode,
		},
	};
	const weightSum = Object.values(config.scoring.weights).reduce(
		(sum, weight) => sum + weight,
		0,
	);
	if (weightSum <= 0) {
		throw new ConfigError("scoring.weights must sum to a positive number.");
	}
	return {
		...config,
		batchSize: overrides.batchSize ?? config.batchSize,
		maxAttempts: overrides.maxAttempts ?? config.maxAttempts,
		provider: overrides.provider ?? config.provider,
		roles,
		packageDir: options.packageDir,
		configPath: options.configPath,
		puzzlesDir: path.resolve(options.packageDir, config.paths.puzzles),
		generationDir: path.resolve(options.packageDir, config.paths.generation),
	};
}

export function loadConfig(
	options: {
		configPath?: string;
		packageDir?: string;
		overrides?: ConfigOverrides;
	} = {},
): ResolvedConfig {
	const packageDir = options.packageDir ?? PACKAGE_DIR;
	const configPath = options.configPath
		? path.resolve(process.cwd(), options.configPath)
		: path.join(packageDir, "config.json");
	let raw: unknown;
	try {
		raw = JSON.parse(readFileSync(configPath, "utf8"));
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new ConfigError(`Could not read config at ${configPath}: ${message}`);
	}
	const resolved = resolveConfig(raw, {
		packageDir,
		configPath,
		...(options.overrides ? { overrides: options.overrides } : {}),
	});
	return resolved;
}
