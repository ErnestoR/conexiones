import path from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { resolveCommission } from "../commission.js";
import {
	ConfigError,
	type ConfigOverrides,
	describeTiers,
	JudgeModeSchema,
	loadConfig,
	PACKAGE_DIR,
	ProviderNameSchema,
} from "../config.js";
import {
	assertDateIsFree,
	batchType,
	localDate,
	resolveDays,
} from "../days.js";
import { loadDotEnv } from "../env.js";
import { PICTOGRAM_COVERAGE, PICTOGRAM_FONT, THEMES } from "../game.js";
import { consoleLogger } from "../logger.js";
import { createRunId } from "../persistence/metadata.js";
import { readExistingPuzzles } from "../persistence/puzzles.js";
import { describeStaging } from "../persistence/replace.js";
import type { PipelineDeps } from "../pipeline/generatePuzzle.js";
import {
	confirmReplacement,
	ReplaceAllRefused,
	type ReplacementPlan,
	runReplaceAll,
} from "../pipeline/replaceAll.js";
import { type BatchResult, runBatch } from "../pipeline/runBatch.js";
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
	AudienceSchema,
	DifficultyTierSchema,
	TILE_KINDS,
	TileKindSchema,
} from "../schema/puzzle.js";

const USAGE = `Usage: pnpm generate [options]

Generates publication-quality Conexiones puzzles into puzzles/NNN.json and
their editorial metadata into generation/NNN.meta.json. New puzzles are added
after the highest existing number; existing files are never touched unless you
pass --replace-all.

Options:
  --count <n>            Puzzles to generate (default: config.batchSize)
  --max-attempts <n>     Architect attempts per puzzle (default: config.maxAttempts)
  --audience kids        Puzzles for primary school children: always easy, one a day of their own, with their
                         own prompts, a judge on every puzzle, and repeats counted among kids puzzles only.
                         Goes with --tiles, --date, --from, --count, --theme and --subject
  --difficulty <tier>    easy | medium | hard for the whole batch (default: config.output.difficulty)
  --tiles <kind>         text | pictogram: every tile one emoji glyph with a Spanish label; always medium, or easy for kids (default: config.output.tiles)
  --from <YYYY-MM-DD>    Each puzzle gets the first day from here on that has none of its type (easy, medium,
                         hard, pictogram or kids), leaving out the days kept for themes (default: today)
  --date <YYYY-MM-DD>    The day of the puzzle instead. One puzzle only (--count is 1)
  --theme <id>           A puzzle about a theme of src/data/themes.json (navidad, ano-nuevo, dia-de-reyes, ...),
                         which players see. Needs --date
  --subject <text>       What all four groups are about. Alone: ordinary puzzles, the subject is not shown.
                         With --theme: narrows the theme
  --model <id>           Model for every role
  --architect-model <id> Model for the architect only
  --solver-model <id>    Model for the blind solver only
  --judge-model <id>     Model for the editorial judge only
  --judge-mode <mode>    always | on-uncertainty | never
  --provider <name>      anthropic-sdk | claude-code | auto (default: config.provider)
  --replace-all          Replace every ordinary puzzle with this batch, numbered from 001 (kids puzzles and
                         900-999 stay).
                         Asks first, needs puzzles/ and generation/ committed, and swaps only when all
                         --count puzzles are accepted
  --yes                  With --replace-all: do not ask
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

/** Asks on the terminal; anything but y/yes is a no, including Ctrl-C and Ctrl-D. */
function askYesNo(question: string): Promise<boolean> {
	const readline = createInterface({
		input: process.stdin,
		output: process.stdout,
	});
	return new Promise((resolve) => {
		readline.once("SIGINT", () => readline.close());
		readline.once("close", () => resolve(false));
		readline.question(question, (answer) => {
			resolve(/^y(es)?$/i.test(answer.trim()));
			readline.close();
		});
	});
}

/**
 * Until the returned function is called, an interrupted run says where its
 * staged puzzles are. The swap itself is synchronous, so a handler runs
 * before it or after it, never during.
 */
function reportStagingOnInterrupt(plan: ReplacementPlan): () => void {
	const signals = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 } as const;
	const names = Object.keys(signals) as (keyof typeof signals)[];
	const onSignal = (signal: NodeJS.Signals) => {
		console.error(`\nInterrupted. ${describeStaging(plan.stagingRoot)}`);
		process.exit(signals[signal as keyof typeof signals]);
	};
	for (const name of names) {
		process.on(name, onSignal);
	}
	return () => {
		for (const name of names) {
			process.off(name, onSignal);
		}
	};
}

async function main(): Promise<number> {
	const { values } = parseArgs({
		options: {
			count: { type: "string" },
			"max-attempts": { type: "string" },
			audience: { type: "string" },
			difficulty: { type: "string" },
			tiles: { type: "string" },
			theme: { type: "string" },
			date: { type: "string" },
			from: { type: "string" },
			subject: { type: "string" },
			model: { type: "string" },
			"architect-model": { type: "string" },
			"solver-model": { type: "string" },
			"judge-model": { type: "string" },
			"judge-mode": { type: "string" },
			provider: { type: "string" },
			"replace-all": { type: "boolean", default: false },
			yes: { type: "boolean", default: false },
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
	} else if (values.date !== undefined) {
		overrides.batchSize = 1;
	}
	const maxAttempts = parsePositiveInt(
		values["max-attempts"],
		"--max-attempts",
	);
	if (maxAttempts !== undefined) {
		overrides.maxAttempts = maxAttempts;
	}
	if (values.audience !== undefined) {
		const audience = AudienceSchema.safeParse(values.audience);
		if (!audience.success) {
			throw new ConfigError(
				`--audience can only be kids, got "${values.audience}". Without it, puzzles are for everybody.`,
			);
		}
		if (values["replace-all"]) {
			throw new ConfigError(
				"--replace-all replaces the ordinary puzzles only, so it cannot be combined with --audience.",
			);
		}
		overrides.audience = audience.data;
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
	const commission = resolveCommission(
		{ theme: values.theme, subject: values.subject },
		THEMES,
	);
	config = { ...config, commission };
	const days = resolveDays(
		{
			date: values.date,
			from: values.from,
			theme: values.theme,
			count: config.batchSize,
		},
		localDate(new Date()),
	);
	if (!values["replace-all"]) {
		const existing = await readExistingPuzzles(config.puzzlesDir);
		assertDateIsFree(days, batchType(config), existing.puzzles);
	}
	const prompts = loadPrompts(config);
	console.log(
		`${config.output.audience ? `Audience: ${config.output.audience}` : `Difficulty tier: ${config.output.difficulty}`} (prompt ${prompts.difficulty.name}.${prompts.difficulty.version})`,
	);
	if (prompts.tiles) {
		console.log(
			`Tiles: pictogram (prompt ${prompts.tiles.name}.${prompts.tiles.version}; ${PICTOGRAM_COVERAGE.size} glyphs in ${PICTOGRAM_FONT.name})`,
		);
	}
	if (commission && prompts.subject) {
		const { theme, subject } = commission;
		console.log(
			`${theme ? `Theme: ${theme.name}` : "Subject, not shown to players"} (prompt ${prompts.subject.name}.${prompts.subject.version})\n  ${subject.replaceAll("\n", "\n  ")}`,
		);
	}
	const mock = values.mock;
	const dryRun = values["dry-run"] || mock;
	const replacement = values["replace-all"]
		? await confirmReplacement(config, {
				runId: createRunId(new Date()),
				count: config.batchSize,
				dryRun,
				yes: values.yes,
				ask: process.stdin.isTTY ? askYesNo : null,
				logger: consoleLogger,
			})
		: null;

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
	};
	const startedAt = performance.now();
	const options = { count: config.batchSize, days, dryRun, mock };
	let batch: BatchResult;
	let replaced = false;
	let replacementMessage: string | null = null;
	if (replacement) {
		const stopReporting = reportStagingOnInterrupt(replacement);
		({
			batch,
			replaced,
			message: replacementMessage,
		} = await runReplaceAll(deps, replacement, options));
		stopReporting();
	} else {
		batch = await runBatch(deps, options);
	}
	const elapsedMs = performance.now() - startedAt;

	console.log("");
	console.log(
		"Puzzle  Day         Result    Attempts  Score  Solver                         Cost",
	);
	for (const line of batch.lines) {
		console.log(
			[
				String(line.id).padStart(3, "0").padEnd(7),
				(line.date ?? "-").padEnd(11),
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
	}
	if (replacementMessage) {
		console.log(replacementMessage);
	}
	const published = replacement ? replaced : batch.totals.accepted > 0;
	if (published && !dryRun) {
		console.log(
			"Next: review the files, then `pnpm publish-puzzles` to commit and push them.",
		);
	}
	const oldSetStayed = replacement !== null && !replaced && !dryRun;
	return batch.totals.failed > 0 || oldSetStayed ? 1 : 0;
}

main()
	.then((code) => {
		process.exitCode = code;
	})
	.catch((error: unknown) => {
		if (error instanceof ReplaceAllRefused) {
			console.error(error.message);
		} else if (error instanceof ConfigError) {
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
