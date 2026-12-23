import path from "node:path";
import { parseArgs } from "node:util";
import {
	ConfigError,
	type ConfigOverrides,
	describeTiers,
	JudgeModeSchema,
	loadConfig,
	PACKAGE_DIR,
	ProviderNameSchema,
} from "../config.js";
import { loadDotEnv } from "../env.js";
import { consoleLogger } from "../logger.js";
import type { PipelineDeps } from "../pipeline/generatePuzzle.js";
import { runBatch } from "../pipeline/runBatch.js";
import { loadPrompts } from "../prompts.js";
import { createFixtureProvider } from "../provider/fixtures.js";
import { formatUsd } from "../provider/pricing.js";
import {
	createProvider,
	describeProvider,
	resolveProviderName,
} from "../provider/select.js";
import type { StructuredCompletionProvider } from "../provider/types.js";
import {
	DifficultyTierSchema,
	TILE_KINDS,
	TileKindSchema,
} from "../schema/puzzle.js";
import { loadPictogramCoverage } from "../validation/pictograms.js";

const USAGE = `Usage: pnpm generate [options]

Generates publication-quality Conexiones puzzles into puzzles/NNN.json and
their editorial metadata into generation/NNN.meta.json.

Options:
  --count <n>            Puzzles to generate (default: config.batchSize)
  --max-attempts <n>     Architect attempts per puzzle (default: config.maxAttempts)
  --difficulty <tier>    easy | medium | hard for the whole batch (default: config.output.difficulty)
  --tiles <kind>         text | pictogram: every tile one emoji glyph with a Spanish label; always medium (default: config.output.tiles)
  --model <id>           Model for every role
  --architect-model <id> Model for the architect only
  --solver-model <id>    Model for the blind solver only
  --judge-model <id>     Model for the editorial judge only
  --judge-mode <mode>    always | on-uncertainty | never
  --provider <name>      anthropic-sdk | claude-code | auto (default: config.provider)
  --dry-run              Run the pipeline but write nothing
  --mock                 Use scripted fixture responses (no API calls; implies --dry-run)
  --config <path>        Alternative config.json
  -h, --help             Show this help

Credentials: with provider "auto" (the default) the pipeline uses the
Anthropic SDK when ANTHROPIC_API_KEY is set (environment or a gitignored .env in
tools/puzzle-pipeline or the repo root) and otherwise the local Claude Code
login through \`claude -p\` (sign in once with \`claude auth login\`).`;

function parsePositiveInt(
	value: string | undefined,
	flag: string,
): number | undefined {
	if (value === undefined) {
		return undefined;
	}
	const parsed = Number.parseInt(value, 10);
	if (
		!Number.isInteger(parsed) ||
		parsed <= 0 ||
		String(parsed) !== value.trim()
	) {
		throw new ConfigError(
			`${flag} expects a positive integer, got "${value}".`,
		);
	}
	return parsed;
}

function formatDuration(ms: number): string {
	const totalSeconds = Math.round(ms / 1000);
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return minutes > 0
		? `${minutes}m${String(seconds).padStart(2, "0")}s`
		: `${seconds}s`;
}

function formatTokens(value: number): string {
	return value.toLocaleString("en-US");
}

async function main(): Promise<number> {
	const { values } = parseArgs({
		options: {
			count: { type: "string" },
			"max-attempts": { type: "string" },
			difficulty: { type: "string" },
			tiles: { type: "string" },
			model: { type: "string" },
			"architect-model": { type: "string" },
			"solver-model": { type: "string" },
			"judge-model": { type: "string" },
			"judge-mode": { type: "string" },
			provider: { type: "string" },
			"dry-run": { type: "boolean", default: false },
			mock: { type: "boolean", default: false },
			config: { type: "string" },
			help: { type: "boolean", short: "h", default: false },
		},
		strict: true,
	});
	if (values.help) {
		console.log(USAGE);
		return 0;
	}

	const overrides: ConfigOverrides = {};
	const count = parsePositiveInt(values.count, "--count");
	if (count !== undefined) {
		overrides.batchSize = count;
	}
	const maxAttempts = parsePositiveInt(
		values["max-attempts"],
		"--max-attempts",
	);
	if (maxAttempts !== undefined) {
		overrides.maxAttempts = maxAttempts;
	}
	if (values.difficulty !== undefined) {
		const tier = DifficultyTierSchema.safeParse(values.difficulty);
		if (!tier.success) {
			throw new ConfigError(
				`--difficulty must be one of ${describeTiers()}, got "${values.difficulty}".`,
			);
		}
		overrides.difficulty = tier.data;
	}
	if (values.tiles !== undefined) {
		const tiles = TileKindSchema.safeParse(values.tiles);
		if (!tiles.success) {
			throw new ConfigError(
				`--tiles must be one of ${TILE_KINDS.join(", ")}, got "${values.tiles}".`,
			);
		}
		overrides.tiles = tiles.data;
	}
	if (values.model) {
		overrides.model = values.model;
	}
	if (values["architect-model"]) {
		overrides.architectModel = values["architect-model"];
	}
	if (values["solver-model"]) {
		overrides.solverModel = values["solver-model"];
	}
	if (values["judge-model"]) {
		overrides.judgeModel = values["judge-model"];
	}
	if (values["judge-mode"] !== undefined) {
		const mode = JudgeModeSchema.safeParse(values["judge-mode"]);
		if (!mode.success) {
			throw new ConfigError(
				`--judge-mode must be one of always, on-uncertainty, never.`,
			);
		}
		overrides.judgeMode = mode.data;
	}
	if (values.provider !== undefined) {
		const name = ProviderNameSchema.safeParse(values.provider);
		if (!name.success) {
			throw new ConfigError(
				`--provider must be one of anthropic-sdk, claude-code, auto.`,
			);
		}
		overrides.provider = name.data;
	}

	let config = loadConfig({
		overrides,
		...(values.config ? { configPath: values.config } : {}),
	});
	const prompts = loadPrompts(config);
	console.log(
		`Difficulty tier: ${config.output.difficulty} (prompt ${prompts.difficulty.name}.${prompts.difficulty.version})`,
	);
	const pictogramCoverage =
		config.output.tiles === "pictogram"
			? loadPictogramCoverage(config.pictogramCoveragePath)
			: null;
	if (prompts.tiles && pictogramCoverage) {
		console.log(
			`Tiles: pictogram (prompt ${prompts.tiles.name}.${prompts.tiles.version}; ${pictogramCoverage.codePoints.size} glyphs in ${pictogramCoverage.font})`,
		);
	}
	const mock = values.mock;
	const dryRun = values["dry-run"] || mock;

	let provider: StructuredCompletionProvider;
	if (mock) {
		provider = createFixtureProvider(config.output.tiles);
		console.log(
			"Mock mode: scripted fixture responses, no API calls, nothing is written.",
		);
	} else {
		const loaded = loadDotEnv([
			path.join(PACKAGE_DIR, ".env"),
			path.resolve(PACKAGE_DIR, "../..", ".env"),
		]);
		for (const file of loaded) {
			console.log(`Loaded ${file}`);
		}
		const providerName = resolveProviderName(config.provider, process.env);
		console.log(`Provider: ${describeProvider(providerName)}`);
		provider = createProvider(providerName);
		config = { ...config, provider: providerName };
	}

	const deps: PipelineDeps = {
		provider,
		config,
		prompts,
		logger: consoleLogger,
		pictogramCoverage,
	};
	const startedAt = performance.now();
	const batch = await runBatch(deps, { count: config.batchSize, dryRun, mock });
	const elapsedMs = performance.now() - startedAt;

	console.log("");
	console.log(
		"Puzzle  Result    Attempts  Score  Solver                         Cost",
	);
	for (const line of batch.lines) {
		console.log(
			[
				String(line.id).padStart(3, "0").padEnd(7),
				(line.ok ? "accepted" : "FAILED").padEnd(9),
				String(line.attempts).padEnd(9),
				(line.score === null ? "-" : line.score.toFixed(1)).padEnd(6),
				(line.status ?? "-").padEnd(30),
				formatUsd(line.costUsd),
			].join(" "),
		);
		if (!line.ok) {
			for (const reason of line.rejectionReasons.slice(-3)) {
				console.log(`        ${reason}`);
			}
		}
	}
	const usage = batch.totals.usage;
	console.log("");
	console.log(
		`Totals: ${batch.totals.accepted} accepted, ${batch.totals.failed} failed | tokens in ${formatTokens(
			usage.inputTokens,
		)} (cache read ${formatTokens(usage.cacheReadInputTokens)}, cache write ${formatTokens(
			usage.cacheCreationInputTokens,
		)}) out ${formatTokens(usage.outputTokens)} | estimated cost ${formatUsd(batch.totals.costUsd)} | ${formatDuration(
			elapsedMs,
		)}`,
	);
	if (batch.totals.accepted > 0) {
		const perPuzzle =
			batch.totals.costUsd === null
				? null
				: batch.totals.costUsd / batch.totals.accepted;
		console.log(`Estimated cost per accepted puzzle: ${formatUsd(perPuzzle)}`);
	}
	if (batch.runLogPath) {
		console.log(`Run log: ${batch.runLogPath}`);
	}
	if (dryRun) {
		console.log(
			batch.totals.accepted > 0
				? "Dry run: nothing was written. Accepted candidates:"
				: "Dry run: nothing was written.",
		);
		for (const result of batch.results) {
			if (result.ok) {
				console.log(JSON.stringify(result.puzzle, null, 2));
			}
		}
	} else if (batch.totals.accepted > 0) {
		console.log(
			"Next: review the files, then `pnpm publish-puzzles` to commit and push them.",
		);
	}
	return batch.totals.failed > 0 ? 1 : 0;
}

main()
	.then((code) => {
		process.exitCode = code;
	})
	.catch((error: unknown) => {
		if (error instanceof ConfigError) {
			console.error(error.message);
			console.error("");
			console.error(USAGE);
		} else {
			console.error(
				error instanceof Error ? (error.stack ?? error.message) : String(error),
			);
		}
		process.exitCode = 2;
	});
