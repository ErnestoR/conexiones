import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { Commission } from "./commission.js";
import { DimensionScoresSchema } from "./schema/judge.js";
import {
	type Audience,
	DIFFICULTY_TIERS,
	type DifficultyTier,
	DifficultyTierSchema,
	KIDS_TIER,
	PICTOGRAM_TIER,
	type TileKind,
	TileKindSchema,
} from "./schema/puzzle.js";

export const PACKAGE_DIR = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
);
export const REPO_ROOT = path.resolve(PACKAGE_DIR, "../..");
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

/** How many decoys of each kind earn full marks for misdirection quality; a zero drops that kind from the score. */
export const MisdirectionExpectationsSchema = z.object({
	nearMiss: z.number().int().nonnegative(),
	falseGroup: z.number().int().nonnegative(),
	ambiguous: z.number().int().nonnegative(),
	reinterpretation: z.number().int().nonnegative(),
	/** Decoys (near-miss, false-group, red-herring) whose words span two or more intended groups. */
	crossGroup: z.number().int().nonnegative(),
});
export type MisdirectionExpectations = z.infer<
	typeof MisdirectionExpectationsSchema
>;

const HardRejectSchema = z.object({
	alternativeCompleteSolution: z.boolean(),
	invalidCategory: z.boolean(),
	inconsistentTransformation: z.boolean(),
	/** A group that the tier expects the blind solver to find (`EXPECTED_SOLVED`) and it missed. */
	expectedMiss: z.boolean(),
	/** With the judge disabled, treat the solver's own flags as confirmed. */
	trustSolverFlagsWithoutJudge: z.boolean(),
});

export const ScoringConfigSchema = z.object({
	weights: DimensionScoresSchema,
	misdirection: MisdirectionExpectationsSchema,
	acceptance: z.object({
		minTotal: z.number().min(0).max(100),
		minPerDimension: DimensionScoresSchema.partial(),
	}),
	hardReject: HardRejectSchema,
});
export type ScoringConfig = z.infer<typeof ScoringConfigSchema>;

/** A tier's scoring: every field optional, merged over the base `scoring`. */
export const ScoringOverrideSchema = z.object({
	weights: DimensionScoresSchema.partial().optional(),
	misdirection: MisdirectionExpectationsSchema.partial().optional(),
	acceptance: z
		.object({
			minTotal: z.number().min(0).max(100).optional(),
			minPerDimension: DimensionScoresSchema.partial().optional(),
		})
		.optional(),
	hardReject: HardRejectSchema.partial().optional(),
});
export type ScoringOverride = z.infer<typeof ScoringOverrideSchema>;

const TierConfigSchema = z.object({
	/** Selects `prompts/difficulty.<tier>.<version>.md`, appended to the architect's system prompt. */
	promptVersion: z.string().min(1),
	scoring: ScoringOverrideSchema.optional(),
});
export type TierConfig = z.infer<typeof TierConfigSchema>;

/** What a run for an audience uses instead of the ordinary settings. */
const AudienceConfigSchema = z.object({
	/**
	 * Selects `prompts/<name>.<audience>.<version>.md` in the place of the
	 * ordinary prompt; `difficulty` is the level, in the place of a tier's
	 * addendum. The blind solver has no version here: it is never told whom a
	 * puzzle is for.
	 */
	promptVersions: z.object({
		architect: z.string().min(1),
		difficulty: z.string().min(1),
		tiles: z.string().min(1),
		subject: z.string().min(1),
		judge: z.string().min(1),
		clues: z.string().min(1),
	}),
	/** Like `validation.maxReusedWords`, against the puzzles of the same audience. */
	maxReusedWords: z.number().int().nonnegative(),
	/** Merged over the base `scoring`, without the tier's. */
	scoring: ScoringOverrideSchema,
	/**
	 * Where the four groups of a puzzle may start: one world of each list, by the
	 * puzzle's day, so that runs at once do not all begin with the same idea.
	 * An odd number in each list gives a world to words one time and to
	 * pictures the next, when they take turns.
	 */
	worlds: z.array(z.array(z.string().min(1)).min(1)),
});
export type AudienceConfig = z.infer<typeof AudienceConfigSchema>;

export const PipelineConfigSchema = z.object({
	batchSize: z.number().int().positive(),
	maxAttempts: z.number().int().positive(),
	provider: ProviderNameSchema.default("auto"),
	paths: z.object({
		puzzles: z.string().min(1),
		generation: z.string().min(1),
		/** Where `--replace-all` keeps a batch until it is complete; same disk as the two above, gitignored. */
		staging: z.string().min(1).default(".staging"),
	}),
	output: z.object({
		language: z.string().min(1),
		difficulty: DifficultyTierSchema.default("hard"),
		tiles: TileKindSchema.default("text"),
	}),
	tiers: z.object({
		easy: TierConfigSchema,
		medium: TierConfigSchema,
		hard: TierConfigSchema,
	}),
	audiences: z.object({ kids: AudienceConfigSchema }),
	/** Per tile kind other than text: the addendum version appended to the architect's system prompt. */
	tiles: z.object({
		pictogram: z.object({ promptVersion: z.string().min(1) }),
	}),
	/** The addendum appended to the architect's system prompt on a run with `--theme` or `--subject`. */
	subject: z.object({ promptVersion: z.string().min(1) }),
	validation: z.object({
		/** Entries a new puzzle may share with all earlier ones, or pictures with those of its month; a repeated category is always rejected. */
		maxReusedWords: z.number().int().nonnegative().default(2),
	}),
	roles: z.object({
		architect: RoleConfigSchema,
		solver: RoleConfigSchema,
		judge: JudgeConfigSchema,
		clues: RoleConfigSchema,
	}),
	scoring: ScoringConfigSchema,
	pricing: z.record(z.string(), ModelPricingSchema),
	shuffleSeedSalt: z.string().min(1),
});
export type PipelineConfig = z.infer<typeof PipelineConfigSchema>;

/**
 * The config a run uses. `output.difficulty` is the tier being generated and
 * `scoring` is already merged with that tier's override from `tiers`.
 */
export interface ResolvedConfig extends PipelineConfig {
	output: PipelineConfig["output"] & {
		/** Absent on a run of ordinary puzzles. */
		audience?: Audience;
	};
	packageDir: string;
	configPath: string;
	puzzlesDir: string;
	generationDir: string;
	stagingDir: string;
	/** What the batch is about; the CLI sets it once the theme list is loaded (see `resolveCommission`). */
	commission: Commission | null;
}

export interface ConfigOverrides {
	batchSize?: number;
	maxAttempts?: number;
	provider?: ProviderName;
	audience?: Audience;
	difficulty?: DifficultyTier;
	tiles?: TileKind;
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

function definedEntries<T extends object>(value: T | undefined): Partial<T> {
	if (!value) {
		return {};
	}
	return Object.fromEntries(
		Object.entries(value).filter(([, entry]) => entry !== undefined),
	) as Partial<T>;
}

/** Pure: lays a tier's partial scoring over the base. Absent fields keep the base value. */
export function applyScoringOverride(
	base: ScoringConfig,
	override: ScoringOverride | undefined,
): ScoringConfig {
	if (!override) {
		return base;
	}
	return {
		weights: { ...base.weights, ...definedEntries(override.weights) },
		misdirection: {
			...base.misdirection,
			...definedEntries(override.misdirection),
		},
		acceptance: {
			minTotal: override.acceptance?.minTotal ?? base.acceptance.minTotal,
			minPerDimension: {
				...base.acceptance.minPerDimension,
				...definedEntries(override.acceptance?.minPerDimension),
			},
		},
		hardReject: { ...base.hardReject, ...definedEntries(override.hardReject) },
	};
}

/**
 * The settings of an audience in the place of the ordinary ones. The judge is
 * the only one who looks for words that the audience may not know, so it
 * reads every puzzle.
 */
function forAudience(
	config: PipelineConfig,
	audience: Audience,
	overrides: ConfigOverrides,
): PipelineConfig {
	if (
		overrides.difficulty !== undefined &&
		overrides.difficulty !== KIDS_TIER
	) {
		throw new ConfigError(
			`Kids puzzles are always ${KIDS_TIER}: --audience ${audience} cannot be combined with --difficulty ${overrides.difficulty}.`,
		);
	}
	if (overrides.judgeMode !== undefined && overrides.judgeMode !== "always") {
		throw new ConfigError(
			`The judge reads every kids puzzle: --audience ${audience} cannot be combined with --judge-mode ${overrides.judgeMode}.`,
		);
	}
	const { promptVersions, maxReusedWords } = config.audiences[audience];
	const { architect, solver, judge, clues } = config.roles;
	return {
		...config,
		tiles: { pictogram: { promptVersion: promptVersions.tiles } },
		subject: { promptVersion: promptVersions.subject },
		validation: { ...config.validation, maxReusedWords },
		roles: {
			architect: { ...architect, promptVersion: promptVersions.architect },
			solver,
			judge: { ...judge, promptVersion: promptVersions.judge, mode: "always" },
			clues: { ...clues, promptVersion: promptVersions.clues },
		},
	};
}

export function describeTiers(): string {
	return DIFFICULTY_TIERS.join(", ");
}

/** Pure: validates raw config JSON, applies overrides, merges the tier's scoring and resolves paths. */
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
	const overrides = options.overrides ?? {};
	const { audience } = overrides;
	const config = audience
		? forAudience(parsed.data, audience, overrides)
		: parsed.data;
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
		clues: {
			...config.roles.clues,
			model: overrides.model ?? config.roles.clues.model,
		},
	};
	const tiles = overrides.tiles ?? config.output.tiles;
	if (
		!audience &&
		tiles === "pictogram" &&
		overrides.difficulty !== undefined &&
		overrides.difficulty !== PICTOGRAM_TIER
	) {
		throw new ConfigError(
			`Pictogram puzzles are always ${PICTOGRAM_TIER}: --tiles pictogram cannot be combined with --difficulty ${overrides.difficulty}.`,
		);
	}
	const difficulty = audience
		? KIDS_TIER
		: tiles === "pictogram"
			? PICTOGRAM_TIER
			: (overrides.difficulty ?? config.output.difficulty);
	const scoring = applyScoringOverride(
		config.scoring,
		(audience ? config.audiences[audience] : config.tiers[difficulty]).scoring,
	);
	const weightSum = Object.values(scoring.weights).reduce(
		(sum, weight) => sum + weight,
		0,
	);
	if (weightSum <= 0) {
		throw new ConfigError(
			`scoring.weights for tier ${difficulty} must sum to a positive number.`,
		);
	}
	return {
		...config,
		batchSize: overrides.batchSize ?? config.batchSize,
		maxAttempts: overrides.maxAttempts ?? config.maxAttempts,
		provider: overrides.provider ?? config.provider,
		output: {
			...config.output,
			...(audience ? { audience } : {}),
			difficulty,
			tiles,
		},
		roles,
		scoring,
		packageDir: options.packageDir,
		configPath: options.configPath,
		puzzlesDir: path.resolve(options.packageDir, config.paths.puzzles),
		generationDir: path.resolve(options.packageDir, config.paths.generation),
		stagingDir: path.resolve(options.packageDir, config.paths.staging),
		commission: null,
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
