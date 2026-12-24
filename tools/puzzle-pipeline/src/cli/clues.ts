import path from "node:path";
import { parseArgs } from "node:util";
import {
	ConfigError,
	type ConfigOverrides,
	loadConfig,
	PACKAGE_DIR,
	ProviderNameSchema,
} from "../config.js";
import { loadDotEnv } from "../env.js";
import { consoleLogger } from "../logger.js";
import { backfillClues } from "../pipeline/backfillClues.js";
import { loadPrompts } from "../prompts.js";
import { formatUsd } from "../provider/pricing.js";
import {
	createProvider,
	describeProvider,
	resolveProviderName,
} from "../provider/select.js";
import { DIFFICULTIES, DifficultySchema } from "../schema/puzzle.js";

const USAGE = `Usage: pnpm write-clues [options]

Writes the clues that puzzles/NNN.json files lack (the first tip of each group)
and changes nothing else in them. A puzzle that has its clues is skipped without
a call, so it is safe to run again. The clues are never printed.

Options:
  --puzzle <n>           Only this puzzle; repeat it for more (default: every real puzzle)
  --group <difficulty>   With one --puzzle and --feedback: write this group's clue again
                         (yellow | green | blue | purple)
  --feedback <text>      What is wrong with the present clue
  --max-attempts <n>     Calls per puzzle (default: config.maxAttempts)
  --model <id>           Model of the clue writer (default: config.roles.clues.model)
  --provider <name>      anthropic-sdk | claude-code | auto (default: config.provider)
  --dry-run              Make the calls but write nothing
  -h, --help             Show this help`;

function positiveInt(value: string, flag: string): number {
	if (!/^0*[1-9]\d*$/.test(value)) {
		throw new ConfigError(
			`${flag} expects a positive integer, got "${value}".`,
		);
	}
	return Number(value);
}

async function main(): Promise<number> {
	const { values } = parseArgs({
		options: {
			puzzle: { type: "string", multiple: true, default: [] },
			group: { type: "string" },
			feedback: { type: "string" },
			"max-attempts": { type: "string" },
			model: { type: "string" },
			provider: { type: "string" },
			"dry-run": { type: "boolean", default: false },
			help: { type: "boolean", short: "h", default: false },
		},
		strict: true,
	});
	if (values.help) {
		console.log(USAGE);
		return 0;
	}
	const ids = values.puzzle.map((value) => positiveInt(value, "--puzzle"));
	const feedback = values.feedback?.trim();
	if (Boolean(values.group) !== Boolean(feedback)) {
		throw new ConfigError(
			"--group and --feedback go together: which clue to write again, and why.",
		);
	}
	if (feedback && ids.length !== 1) {
		throw new ConfigError("--group and --feedback need exactly one --puzzle.");
	}
	const group = DifficultySchema.safeParse(values.group);
	if (values.group && !group.success) {
		throw new ConfigError(`--group must be one of ${DIFFICULTIES.join(", ")}.`);
	}

	const overrides: ConfigOverrides = {};
	if (values["max-attempts"] !== undefined) {
		overrides.maxAttempts = positiveInt(
			values["max-attempts"],
			"--max-attempts",
		);
	}
	if (values.model) {
		overrides.model = values.model;
	}
	if (values.provider !== undefined) {
		const name = ProviderNameSchema.safeParse(values.provider);
		if (!name.success) {
			throw new ConfigError(
				"--provider must be one of anthropic-sdk, claude-code, auto.",
			);
		}
		overrides.provider = name.data;
	}
	const config = loadConfig({ overrides });
	loadDotEnv([
		path.join(PACKAGE_DIR, ".env"),
		path.resolve(PACKAGE_DIR, "../..", ".env"),
	]);
	const providerName = resolveProviderName(config.provider, process.env);
	console.log(`Provider: ${describeProvider(providerName)}`);

	const { log, logPath } = await backfillClues(
		{
			provider: createProvider(providerName),
			config: { ...config, provider: providerName },
			prompts: loadPrompts(config),
			logger: consoleLogger,
		},
		{
			ids,
			rewrite:
				group.success && feedback ? { difficulty: group.data, feedback } : null,
			dryRun: values["dry-run"],
		},
	);
	const { written, failed, usage, costUsd } = log.totals;
	if (log.results.length === 0) {
		console.log("Every puzzle has its clues: nothing to write.");
		return 0;
	}
	console.log(
		`Totals: ${written} clue(s) written, ${failed} failed | tokens in ${usage.inputTokens} (cache read ${usage.cacheReadInputTokens}, cache write ${usage.cacheCreationInputTokens}) out ${usage.outputTokens} | estimated cost ${formatUsd(costUsd)}`,
	);
	if (logPath) {
		console.log(
			`Run log: ${logPath}\nNext: read the clues in the files (they are spoilers), then \`pnpm publish-puzzles\`.`,
		);
	}
	return failed > 0 ? 1 : 0;
}

main()
	.then((code) => {
		process.exitCode = code;
	})
	.catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error));
		if (error instanceof ConfigError) {
			console.error(`\n${USAGE}`);
		}
		process.exitCode = 2;
	});
