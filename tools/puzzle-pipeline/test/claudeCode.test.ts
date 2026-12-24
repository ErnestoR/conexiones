import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generatePuzzle } from "../src/pipeline/generatePuzzle.js";
import { runBatch } from "../src/pipeline/runBatch.js";
import {
	buildChildEnv,
	type CommandRequest,
	type CommandResult,
	createClaudeCodeProvider,
	flattenMessages,
	parseEnvelope,
	servedModel,
} from "../src/provider/claudeCode.js";
import {
	SAMPLE_ARCHITECT_OUTPUT,
	SAMPLE_SOLVER_OUTPUT_EXACT,
} from "../src/provider/fixtures.js";
import { resolveProviderName } from "../src/provider/select.js";
import {
	ProviderOutputError,
	ProviderRequestError,
	type StructuredRequest,
} from "../src/provider/types.js";
import { type SolverOutput, SolverOutputSchema } from "../src/schema/solver.js";
import {
	anyDay,
	createTempDirs,
	sampleClues,
	testConfig,
	testDeps,
} from "./helpers.js";

const SOLVER_USAGE = {
	input_tokens: 12,
	output_tokens: 345,
	cache_read_input_tokens: 1000,
	cache_creation_input_tokens: 200,
};

/** A `claude -p --output-format json` result envelope, as observed from Claude Code 2.1. */
function envelope(overrides: Record<string, unknown> = {}): string {
	return JSON.stringify({
		type: "result",
		subtype: "success",
		is_error: false,
		stop_reason: "tool_use",
		num_turns: 2,
		result: JSON.stringify(SAMPLE_SOLVER_OUTPUT_EXACT),
		structured_output: SAMPLE_SOLVER_OUTPUT_EXACT,
		total_cost_usd: 0.0123,
		usage: SOLVER_USAGE,
		modelUsage: {
			"claude-opus-5-6": { canonicalModel: "claude-opus-5-6", costUSD: 0.0123 },
		},
		session_id: "session-1",
		uuid: "uuid-1",
		duration_ms: 1500,
		...overrides,
	});
}

function exited(
	stdout: string,
	extra: Partial<CommandResult> = {},
): CommandResult {
	return {
		stdout,
		stderr: "",
		exitCode: 0,
		signal: null,
		timedOut: false,
		...extra,
	};
}

function solverRequest(): StructuredRequest<SolverOutput> {
	return {
		role: "solver",
		model: "claude-opus-5-6",
		effort: "high",
		maxTokens: 16000,
		system: "SOLVER SYSTEM PROMPT",
		messages: [{ role: "user", content: "Solve this board.\n 1. GUITARRA" }],
		schema: SolverOutputSchema,
		schemaName: "conexiones_solver_report",
	};
}

function fakeRunner(results: CommandResult[]) {
	const calls: CommandRequest[] = [];
	return {
		calls,
		run: async (request: CommandRequest): Promise<CommandResult> => {
			calls.push(request);
			const next = results.shift();
			if (!next) {
				throw new Error("fake runner: no scripted result left");
			}
			return next;
		},
	};
}

const SESSION_ENV = {
	PATH: "/usr/bin",
	HOME: "/home/tester",
	CLAUDE_CONFIG_DIR: "/home/tester/.claude",
	CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat-keep",
	CLAUDECODE: "1",
	CLAUDE_CODE_SESSION_ID: "parent-session",
	CLAUDE_CODE_ENTRYPOINT: "sdk-ts",
	CLAUDE_CODE_SESSION_ATTENDED: "0",
	CLAUDE_EFFORT: "xhigh",
	CLAUDE_AGENT_SDK_VERSION: "0.3.35",
	ANTHROPIC_API_KEY: "sk-ant-should-not-leak",
	ANTHROPIC_BASE_URL: "https://proxy.example.test",
};

function provider(run: (request: CommandRequest) => Promise<CommandResult>) {
	return createClaudeCodeProvider({
		run,
		env: SESSION_ENV,
		timeoutMs: 1234,
		cwd: "/tmp/neutral",
	});
}

describe("claude-code provider", () => {
	it("runs one tool-less headless call and maps output, usage and cost from the envelope", async () => {
		const runner = fakeRunner([exited(envelope())]);
		const completion = await provider(runner.run).complete(solverRequest());

		expect(completion.output).toEqual(SAMPLE_SOLVER_OUTPUT_EXACT);
		expect(completion.usage).toEqual({
			inputTokens: 12,
			outputTokens: 345,
			cacheReadInputTokens: 1000,
			cacheCreationInputTokens: 200,
		});
		expect(completion.costUsd).toBe(0.0123);
		expect(completion.model).toBe("claude-opus-5-6");
		expect(completion.stopReason).toBe("tool_use");
		expect(completion.requestId).toBe("uuid-1");

		expect(runner.calls).toHaveLength(1);
		const call = runner.calls[0];
		expect(call?.command).toBe("claude");
		expect(call?.cwd).toBe("/tmp/neutral");
		expect(call?.timeoutMs).toBe(1234);
		expect(call?.input).toBe("Solve this board.\n 1. GUITARRA");
		const args = call?.args ?? [];
		expect(args[0]).toBe("-p");
		const flag = (name: string): string | undefined =>
			args[args.indexOf(name) + 1];
		expect(flag("--output-format")).toBe("json");
		expect(flag("--model")).toBe("claude-opus-5-6");
		expect(flag("--effort")).toBe("high");
		expect(flag("--system-prompt")).toBe("SOLVER SYSTEM PROMPT");
		expect(flag("--tools")).toBe("");
		expect(flag("--setting-sources")).toBe("");
		expect(args).toContain("--no-session-persistence");
		expect(args).toContain("--strict-mcp-config");
		const schema = JSON.parse(flag("--json-schema") ?? "null") as {
			type: string;
			required?: string[];
			additionalProperties?: boolean;
		};
		expect(schema.type).toBe("object");
		expect(schema.required).toContain("solution");
		expect(schema.additionalProperties).toBe(false);
	});

	it("drops every CLAUDE* session variable except the login configuration, and the API key", () => {
		const child = buildChildEnv(SESSION_ENV);
		expect(child).toEqual({
			PATH: "/usr/bin",
			HOME: "/home/tester",
			CLAUDE_CONFIG_DIR: "/home/tester/.claude",
			CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat-keep",
			ANTHROPIC_BASE_URL: "https://proxy.example.test",
		});
	});

	it("names the requested model even when the CLI lists a side model first", () => {
		const twoModels = parseEnvelope(
			envelope({
				modelUsage: {
					"claude-haiku-5-5": {
						outputTokens: 40,
						canonicalModel: "claude-haiku-5-5",
					},
					"claude-opus-5-6": {
						outputTokens: 7200,
						canonicalModel: "claude-opus-5-6",
					},
				},
			}),
		);
		if (!twoModels) {
			throw new Error("envelope did not parse");
		}
		expect(servedModel(twoModels, "claude-opus-5-6")).toBe("claude-opus-5-6");
		expect(servedModel(twoModels, "claude-sonnet-5-6")).toBe("claude-opus-5-6");
		const noUsage = parseEnvelope(envelope({ modelUsage: {} }));
		expect(servedModel(noUsage ?? twoModels, "claude-sonnet-5-6")).toBe(
			noUsage ? "claude-sonnet-5-6" : "claude-opus-5-6",
		);
	});

	it("passes a single user message verbatim and transcribes multi-turn conversations", () => {
		expect(flattenMessages([{ role: "user", content: "only turn" }])).toBe(
			"only turn",
		);
		const flattened = flattenMessages([
			{ role: "user", content: "Design a puzzle." },
			{ role: "assistant", content: '{"candidate":1}' },
			{ role: "user", content: "Feedback: fix purple." },
		]);
		expect(flattened.indexOf("Design a puzzle.")).toBeLessThan(
			flattened.indexOf('{"candidate":1}'),
		);
		expect(flattened.indexOf('{"candidate":1}')).toBeLessThan(
			flattened.indexOf("Feedback: fix purple."),
		);
		expect(flattened).toMatch(/reply to the last user message/i);
	});

	it("retries once when the reply is not valid JSON and sums the usage of both calls", async () => {
		const runner = fakeRunner([
			exited(
				envelope({
					structured_output: undefined,
					result: "Here is the solution: {not json",
					total_cost_usd: 0.01,
				}),
			),
			exited(envelope({ total_cost_usd: 0.02 })),
		]);
		const completion = await provider(runner.run).complete(solverRequest());
		expect(runner.calls).toHaveLength(2);
		expect(runner.calls[1]?.input).toBe(runner.calls[0]?.input);
		expect(completion.output).toEqual(SAMPLE_SOLVER_OUTPUT_EXACT);
		expect(completion.usage.outputTokens).toBe(690);
		expect(completion.costUsd).toBeCloseTo(0.03, 6);
	});

	it("accepts a fenced JSON text result when the CLI gives no structured_output", async () => {
		const runner = fakeRunner([
			exited(
				envelope({
					structured_output: undefined,
					result: `\`\`\`json\n${JSON.stringify(SAMPLE_SOLVER_OUTPUT_EXACT)}\n\`\`\``,
				}),
			),
		]);
		const completion = await provider(runner.run).complete(solverRequest());
		expect(completion.output).toEqual(SAMPLE_SOLVER_OUTPUT_EXACT);
	});

	it("fails with schema-mismatch after the retry when the output never fits the schema", async () => {
		const broken = { ...SAMPLE_SOLVER_OUTPUT_EXACT, complete: "yes" };
		const runner = fakeRunner([
			exited(envelope({ structured_output: broken })),
			exited(envelope({ structured_output: undefined, result: "nope" })),
		]);
		const error = await provider(runner.run)
			.complete(solverRequest())
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderOutputError);
		if (!(error instanceof ProviderOutputError)) {
			return;
		}
		expect(error.kind).toBe("schema-mismatch");
		expect(error.message).toMatch(/after 2 call/);
		expect(error.usage.outputTokens).toBe(690);
		expect(error.costUsd).toBeCloseTo(0.0246, 6);
		expect(runner.calls).toHaveLength(2);
	});

	it("maps a refusal with no output to a refusal output error", async () => {
		const runner = fakeRunner([
			exited(
				envelope({
					structured_output: undefined,
					result: "",
					stop_reason: "refusal",
				}),
			),
		]);
		const error = await provider(runner.run)
			.complete(solverRequest())
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderOutputError);
		expect((error as ProviderOutputError).kind).toBe("refusal");
		expect(runner.calls).toHaveLength(1);
	});

	it("reports a missing login as a non-retryable request error with the sign-in command", async () => {
		const runner = fakeRunner([
			exited(
				envelope({
					is_error: true,
					api_error_status: null,
					api_error: "no_credential",
					result: "Not logged in · Please run /login",
					structured_output: undefined,
					total_cost_usd: 0,
					usage: {},
					modelUsage: {},
				}),
				{ exitCode: 1 },
			),
		]);
		const error = await provider(runner.run)
			.complete(solverRequest())
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderRequestError);
		if (!(error instanceof ProviderRequestError)) {
			return;
		}
		expect(error.retryable).toBe(false);
		expect(error.message).toContain("claude auth login");
		expect(error.message).toContain("Not logged in");
	});

	it("marks API errors retryable by HTTP status", async () => {
		const overloaded = fakeRunner([
			exited(
				envelope({
					is_error: true,
					api_error_status: 529,
					result: "Overloaded",
					structured_output: undefined,
				}),
			),
		]);
		const error = await provider(overloaded.run)
			.complete(solverRequest())
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderRequestError);
		expect((error as ProviderRequestError).retryable).toBe(true);
		expect((error as ProviderRequestError).status).toBe(529);

		const missingModel = fakeRunner([
			exited(
				envelope({
					is_error: true,
					api_error_status: 404,
					result: "There's an issue with the selected model",
					structured_output: undefined,
				}),
			),
		]);
		const notFound = await provider(missingModel.run)
			.complete(solverRequest())
			.catch((caught: unknown) => caught);
		expect((notFound as ProviderRequestError).retryable).toBe(false);
	});

	it("turns a non-zero exit without an envelope into a request error that quotes stderr", async () => {
		const runner = fakeRunner([
			exited("", {
				exitCode: 3,
				stderr: "first line\nError: something broke",
			}),
		]);
		const error = await provider(runner.run)
			.complete(solverRequest())
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderRequestError);
		if (!(error instanceof ProviderRequestError)) {
			return;
		}
		expect(error.retryable).toBe(false);
		expect(error.message).toContain("exit code 3");
		expect(error.message).toContain("something broke");
	});

	it("turns a timed-out child into a retryable request error", async () => {
		const runner = fakeRunner([
			exited("", { exitCode: null, signal: "SIGTERM", timedOut: true }),
		]);
		const error = await provider(runner.run)
			.complete(solverRequest())
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderRequestError);
		if (!(error instanceof ProviderRequestError)) {
			return;
		}
		expect(error.retryable).toBe(true);
		expect(error.message).toMatch(/did not finish within 1s/);
	});

	it("finds the envelope even when other lines precede it on stdout", () => {
		const parsed = parseEnvelope(`warming up\n${envelope()}\n`);
		expect(parsed?.structured_output).toEqual(SAMPLE_SOLVER_OUTPUT_EXACT);
		expect(parseEnvelope("not json at all")).toBeNull();
	});
});

describe("claude-code provider inside the pipeline", () => {
	it.each([
		[
			"stderr",
			exited("", {
				exitCode: 1,
				stderr: `Cannot read ${os.homedir()}/.claude.json`,
			}),
		],
		[
			"its JSON result",
			exited(
				envelope({
					is_error: true,
					result: `Cannot read ${os.homedir()}/.claude.json`,
					structured_output: undefined,
				}),
				{ exitCode: 1 },
			),
		],
	])(
		"saves an error from %s without the home folder: the run log is public",
		async (_, failed) => {
			const dirs = await createTempDirs();
			const batch = await runBatch(
				testDeps(provider(fakeRunner([failed]).run), testConfig(dirs)),
				{ count: 1, dryRun: false },
			);
			const saved = await readFile(batch.runLogPath ?? "", "utf8");
			expect(saved).toContain("Cannot read ~/.claude.json");
			expect(saved).not.toContain(os.homedir());
		},
	);

	it("drives architect, solver and clue writer through separate subprocesses; the solver's stdin holds only the board", async () => {
		const runner = fakeRunner([
			exited(
				envelope({
					structured_output: SAMPLE_ARCHITECT_OUTPUT,
					result: JSON.stringify(SAMPLE_ARCHITECT_OUTPUT),
					total_cost_usd: 0.5,
				}),
			),
			exited(envelope({ total_cost_usd: 0.25 })),
			exited(
				envelope({
					structured_output: { clues: sampleClues() },
					total_cost_usd: 0.05,
				}),
			),
		]);
		const dirs = await createTempDirs();
		const config = testConfig(dirs, (raw) => {
			raw.provider = "claude-code";
		});
		const result = await generatePuzzle(
			testDeps(provider(runner.run), config),
			{
				id: 1,
				plan: anyDay,
				output: null,
				runId: "run-cc",
			},
		);
		expect(result.ok).toBe(true);
		if (!result.ok) {
			return;
		}
		expect(result.meta.config.provider).toBe("claude-code");
		expect(result.meta.attempts[0]?.architect?.costUsd).toBe(0.5);
		expect(result.meta.attempts[0]?.solver?.costUsd).toBe(0.25);
		expect(result.meta.summary.costUsd).toBeCloseTo(0.8, 6);

		expect(runner.calls).toHaveLength(3);
		const [architectCall, solverCall] = runner.calls;
		const flagOf = (call: CommandRequest | undefined, name: string) =>
			call?.args[call.args.indexOf(name) + 1];
		expect(flagOf(architectCall, "--system-prompt")).not.toBe(
			flagOf(solverCall, "--system-prompt"),
		);
		const solverInput = solverCall?.input ?? "";
		expect(solverInput).toContain("GUITARRA");
		expect(solverInput).not.toContain("Guitarra");
		for (const group of SAMPLE_ARCHITECT_OUTPUT.groups) {
			expect(solverInput).not.toContain(group.category);
			expect(solverInput).not.toContain(group.difficulty);
		}
		expect(solverInput).not.toContain(architectCall?.input ?? "ARCHITECT");
	});
});

describe("runCommand (real subprocess)", () => {
	async function fakeClaude(body: string): Promise<string> {
		const dir = await mkdtemp(path.join(os.tmpdir(), "fake-claude-"));
		const file = path.join(dir, "claude");
		await writeFile(file, `#!/bin/sh\n${body}\n`);
		await chmod(file, 0o755);
		return file;
	}

	it("feeds the prompt on stdin, passes empty-string flags intact and reads the envelope", async () => {
		const dir = await mkdtemp(path.join(os.tmpdir(), "fake-claude-io-"));
		const envelopeFile = path.join(dir, "envelope.json");
		const argsFile = path.join(dir, "args.txt");
		const stdinFile = path.join(dir, "stdin.txt");
		await writeFile(envelopeFile, envelope());
		const command = await fakeClaude(
			[
				`cat > "${stdinFile}"`,
				`for arg in "$@"; do printf '%s\\n' "<$arg>"; done > "${argsFile}"`,
				`echo '[claude-code:unrecognized_model] {"model":"x"}' >&2`,
				`cat "${envelopeFile}"`,
			].join("\n"),
		);
		const completion = await createClaudeCodeProvider({
			command,
			env: { ...process.env, CLAUDECODE: "1" },
			timeoutMs: 20_000,
		}).complete(solverRequest());
		expect(completion.output).toEqual(SAMPLE_SOLVER_OUTPUT_EXACT);
		expect(await readFile(stdinFile, "utf8")).toBe(
			"Solve this board.\n 1. GUITARRA",
		);
		const args = (await readFile(argsFile, "utf8")).split("\n");
		expect(args).toContain("<--tools>");
		expect(args[args.indexOf("<--tools>") + 1]).toBe("<>");
		expect(args).toContain("<--model>");
	});

	it("kills a child that exceeds the timeout", async () => {
		const command = await fakeClaude("sleep 30");
		const startedAt = Date.now();
		const error = await createClaudeCodeProvider({
			command,
			timeoutMs: 300,
		})
			.complete(solverRequest())
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderRequestError);
		expect((error as ProviderRequestError).retryable).toBe(true);
		expect(Date.now() - startedAt).toBeLessThan(10_000);
	});

	it("reports a non-zero exit with stderr", async () => {
		const command = await fakeClaude("echo 'boom on stderr' >&2\nexit 3");
		const error = await createClaudeCodeProvider({
			command,
			timeoutMs: 20_000,
		})
			.complete(solverRequest())
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderRequestError);
		expect((error as ProviderRequestError).message).toContain("exit code 3");
		expect((error as ProviderRequestError).message).toContain("boom on stderr");
	});

	it("explains a missing executable", async () => {
		const error = await createClaudeCodeProvider({
			command: "/nonexistent/path/to/claude",
			timeoutMs: 20_000,
		})
			.complete(solverRequest())
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderRequestError);
		expect((error as ProviderRequestError).retryable).toBe(false);
		expect((error as ProviderRequestError).message).toContain("was not found");
	});
});

describe("resolveProviderName", () => {
	it("picks the SDK when a key is set and Claude Code otherwise", () => {
		expect(resolveProviderName("auto", { ANTHROPIC_API_KEY: "sk-ant-x" })).toBe(
			"anthropic-sdk",
		);
		expect(resolveProviderName("auto", {})).toBe("claude-code");
		expect(resolveProviderName("auto", { ANTHROPIC_API_KEY: "  " })).toBe(
			"claude-code",
		);
		expect(
			resolveProviderName("claude-code", { ANTHROPIC_API_KEY: "sk-ant-x" }),
		).toBe("claude-code");
		expect(resolveProviderName("anthropic-sdk", {})).toBe("anthropic-sdk");
	});
});
