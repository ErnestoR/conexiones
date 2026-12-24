import { spawn } from "node:child_process";
import os from "node:os";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { addCost } from "./pricing.js";
import {
	addUsage,
	EMPTY_USAGE,
	type ProviderMessage,
	ProviderOutputError,
	type ProviderOutputErrorKind,
	ProviderRequestError,
	type StructuredCompletion,
	type StructuredCompletionProvider,
	type StructuredRequest,
	type TokenUsage,
} from "./types.js";

/** One subprocess invocation. Tests replace the runner; nothing else in the provider touches the OS. */
export interface CommandRequest {
	command: string;
	args: string[];
	/** Written to the child's stdin: the prompt. */
	input: string;
	env: Record<string, string>;
	cwd: string;
	timeoutMs: number;
}

export interface CommandResult {
	stdout: string;
	stderr: string;
	exitCode: number | null;
	signal: NodeJS.Signals | null;
	timedOut: boolean;
}

export type CommandRunner = (request: CommandRequest) => Promise<CommandResult>;

export interface ClaudeCodeProviderOptions {
	/** Executable to spawn; resolved on PATH unless absolute. */
	command?: string;
	/** Wall-clock limit per call; the child is killed when it elapses. */
	timeoutMs?: number;
	/** Environment the child's is derived from (default `process.env`). */
	env?: NodeJS.ProcessEnv;
	/** Working directory of the child; a neutral folder by default so no CLAUDE.md or project settings leak in. */
	cwd?: string;
	/** Extra calls made when the reply is not valid JSON for the schema. */
	malformedOutputRetries?: number;
	run?: CommandRunner;
}

export const DEFAULT_CLAUDE_COMMAND = "claude";
export const DEFAULT_CLAUDE_TIMEOUT_MS = 10 * 60 * 1000;
const KILL_GRACE_MS = 5_000;
const RETRYABLE_STATUSES = new Set([408, 409, 429, 500, 502, 503, 504, 529]);

/**
 * `CLAUDE*` variables that are the user's own configuration and must reach
 * the child: where the login lives, a long-lived token, cloud providers.
 * Every other `CLAUDE*` variable is dropped: a running Claude Code session
 * sets dozens for its children (`CLAUDECODE`, `CLAUDE_CODE_SESSION_ID`,
 * `CLAUDE_CODE_ENTRYPOINT`, ...) which can make a nested `claude` refuse to
 * start or, as observed, bolt an extra Haiku call onto every request.
 */
export const KEPT_CLAUDE_ENV_VARS: readonly string[] = [
	"CLAUDE_CONFIG_DIR",
	"CLAUDE_CODE_OAUTH_TOKEN",
	"CLAUDE_CODE_USE_BEDROCK",
	"CLAUDE_CODE_USE_VERTEX",
	"CLAUDE_CODE_USE_FOUNDRY",
	"CLAUDE_CODE_SKIP_BEDROCK_AUTH",
	"CLAUDE_CODE_SKIP_VERTEX_AUTH",
];

/**
 * API key variables are dropped too: with a key in the environment the child
 * would bill the key instead of the login this provider exists for (`auto`
 * picks the SDK provider when a key is set).
 */
export const STRIPPED_ENV_VARS: readonly string[] = [
	"ANTHROPIC_API_KEY",
	"ANTHROPIC_AUTH_TOKEN",
];

export function buildChildEnv(env: NodeJS.ProcessEnv): Record<string, string> {
	const child: Record<string, string> = {};
	for (const [key, value] of Object.entries(env)) {
		if (value === undefined || STRIPPED_ENV_VARS.includes(key)) {
			continue;
		}
		if (key.startsWith("CLAUDE") && !KEPT_CLAUDE_ENV_VARS.includes(key)) {
			continue;
		}
		child[key] = value;
	}
	return child;
}

/**
 * `claude -p` takes one prompt, so a multi-turn request is rendered as a
 * transcript. A single user message passes through verbatim, which keeps the
 * blind solver's input exactly the board text.
 */
export function flattenMessages(messages: readonly ProviderMessage[]): string {
	const only = messages[0];
	if (messages.length === 1 && only?.role === "user") {
		return only.content;
	}
	const turns = messages.map((message) =>
		message.role === "user"
			? `## User\n\n${message.content}`
			: `## Assistant (your earlier reply)\n\n${message.content}`,
	);
	return [
		"The conversation so far is transcribed below. Reply to the last user message.",
		"",
		...turns,
	].join("\n\n");
}

/**
 * Headless, single-turn, tool-less invocation. `--json-schema` makes the CLI
 * enforce the same JSON schema the SDK provider sends, and the result
 * envelope carries the parsed `structured_output`, token usage and a cost
 * estimate. Settings files, hooks, MCP servers and skills are all disabled so
 * nothing but the system prompt and the prompt reaches the model.
 */
export function buildArgs<T>(request: StructuredRequest<T>): string[] {
	return [
		"-p",
		"--output-format",
		"json",
		"--json-schema",
		JSON.stringify(zodOutputFormat(request.schema).schema),
		"--system-prompt",
		request.system,
		"--model",
		request.model,
		"--effort",
		request.effort,
		"--tools",
		"",
		"--no-session-persistence",
		"--setting-sources",
		"",
		"--strict-mcp-config",
		"--disable-slash-commands",
	];
}

const UsageSchema = z.looseObject({
	input_tokens: z.number().nullable().optional(),
	output_tokens: z.number().nullable().optional(),
	cache_read_input_tokens: z.number().nullable().optional(),
	cache_creation_input_tokens: z.number().nullable().optional(),
});

/** The `--output-format json` result envelope; only the fields read here are typed. */
const ModelUsageSchema = z.looseObject({
	canonicalModel: z.string().nullable().optional(),
	outputTokens: z.number().nullable().optional(),
});

const ResultEnvelopeSchema = z.looseObject({
	type: z.string().optional(),
	subtype: z.string().optional(),
	is_error: z.boolean().optional(),
	result: z.unknown().optional(),
	structured_output: z.unknown().optional(),
	stop_reason: z.string().nullable().optional(),
	api_error_status: z.number().nullable().optional(),
	api_error: z.string().nullable().optional(),
	total_cost_usd: z.number().nullable().optional(),
	usage: UsageSchema.nullable().optional(),
	modelUsage: z.record(z.string(), ModelUsageSchema).nullable().optional(),
	session_id: z.string().optional(),
	uuid: z.string().optional(),
});
export type ResultEnvelope = z.infer<typeof ResultEnvelopeSchema>;

function parseJsonObject(text: string): unknown {
	try {
		const value: unknown = JSON.parse(text);
		return typeof value === "object" && value !== null ? value : undefined;
	} catch {
		return undefined;
	}
}

/** Finds the result envelope on stdout: the whole output, or the last JSON line that is one. */
export function parseEnvelope(stdout: string): ResultEnvelope | null {
	const candidates = [stdout.trim(), ...stdout.split("\n").reverse()];
	for (const candidate of candidates) {
		const trimmed = candidate.trim();
		if (!trimmed.startsWith("{")) {
			continue;
		}
		const parsed = ResultEnvelopeSchema.safeParse(parseJsonObject(trimmed));
		if (parsed.success && (parsed.data.type ?? "result") === "result") {
			return parsed.data;
		}
	}
	return null;
}

function toUsage(envelope: ResultEnvelope): TokenUsage {
	const usage = envelope.usage ?? {};
	return {
		inputTokens: usage.input_tokens ?? 0,
		outputTokens: usage.output_tokens ?? 0,
		cacheReadInputTokens: usage.cache_read_input_tokens ?? 0,
		cacheCreationInputTokens: usage.cache_creation_input_tokens ?? 0,
	};
}

/**
 * `modelUsage` can list more than one model (the CLI may run side calls on a
 * small model), so the entry for the requested model wins and otherwise the
 * one that produced the most output.
 */
export function servedModel(
	envelope: ResultEnvelope,
	requested: string,
): string {
	const entries = Object.entries(envelope.modelUsage ?? {}).map(
		([key, usage]) => ({
			model: usage.canonicalModel ?? key,
			outputTokens: usage.outputTokens ?? 0,
		}),
	);
	const exact = entries.find((entry) => entry.model === requested);
	if (exact) {
		return exact.model;
	}
	const busiest = entries.sort((a, b) => b.outputTokens - a.outputTokens)[0];
	return busiest?.model ?? requested;
}

type Extracted =
	| { kind: "value"; value: unknown }
	| { kind: "invalid-json"; reason: string }
	| { kind: "none" };

/** Prefers the CLI's parsed `structured_output`; falls back to the text result, with Markdown fences stripped. */
function extractOutput(envelope: ResultEnvelope): Extracted {
	if (
		envelope.structured_output !== undefined &&
		envelope.structured_output !== null
	) {
		return { kind: "value", value: envelope.structured_output };
	}
	if (typeof envelope.result !== "string" || envelope.result.trim() === "") {
		return { kind: "none" };
	}
	const text = envelope.result
		.trim()
		.replace(/^```(?:json)?\s*/i, "")
		.replace(/\s*```$/, "");
	try {
		return { kind: "value", value: JSON.parse(text) };
	} catch (error) {
		return {
			kind: "invalid-json",
			reason: `result is not JSON (${error instanceof Error ? error.message : String(error)})`,
		};
	}
}

function formatIssues(error: z.ZodError): string {
	const shown = error.issues
		.slice(0, 5)
		.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
		.join("; ");
	const rest = error.issues.length - 5;
	return rest > 0 ? `${shown}; and ${rest} more` : shown;
}

/** The end of what the command said, without the home folder's name: it is saved in the run log, which is public. */
function tail(text: string, lines = 5): string {
	const kept = text.trim().split("\n").slice(-lines).join("\n").trim();
	return kept === "" ? "" : `\n${kept.replaceAll(os.homedir(), "~")}`;
}

function describeExit(result: CommandResult): string {
	return result.signal
		? `signal ${result.signal}`
		: `exit code ${result.exitCode ?? "unknown"}`;
}

function toEnvelopeError(
	envelope: ResultEnvelope,
	command: string,
): ProviderRequestError {
	const status = envelope.api_error_status ?? null;
	const detail =
		typeof envelope.result === "string" && envelope.result.trim() !== ""
			? envelope.result.trim()
			: (envelope.subtype ?? "unknown error");
	const notSignedIn =
		status === 401 ||
		status === 403 ||
		envelope.api_error === "no_credential" ||
		/not logged in/i.test(detail);
	if (notSignedIn) {
		return new ProviderRequestError(
			`Claude Code is not signed in or its login expired (${detail}). Run \`claude auth login\`, or set ANTHROPIC_API_KEY to use the anthropic-sdk provider.`,
			{ status, retryable: false },
		);
	}
	return new ProviderRequestError(
		`\`${command} -p\` reported an error${status === null ? "" : ` (HTTP ${status})`}: ${detail}`,
		{ status, retryable: status !== null && RETRYABLE_STATUSES.has(status) },
	);
}

function toSpawnError(error: unknown, command: string): ProviderRequestError {
	const code = (error as NodeJS.ErrnoException | null)?.code;
	if (code === "ENOENT") {
		return new ProviderRequestError(
			`\`${command}\` was not found. Install Claude Code and sign in with \`claude auth login\`, or set ANTHROPIC_API_KEY to use the anthropic-sdk provider.`,
			{ status: null, retryable: false, cause: error },
		);
	}
	const message = error instanceof Error ? error.message : String(error);
	return new ProviderRequestError(`Could not run \`${command}\`: ${message}`, {
		status: null,
		retryable: false,
		cause: error,
	});
}

/** Spawns the command, feeds it the prompt on stdin and kills it when the timeout elapses. */
export const runCommand: CommandRunner = (request) =>
	new Promise((resolve, reject) => {
		const child = spawn(request.command, request.args, {
			cwd: request.cwd,
			env: request.env,
			stdio: ["pipe", "pipe", "pipe"],
		});
		let stdout = "";
		let stderr = "";
		let timedOut = false;
		let settled = false;
		child.stdout.setEncoding("utf8");
		child.stdout.on("data", (chunk: string) => {
			stdout += chunk;
		});
		child.stderr.setEncoding("utf8");
		child.stderr.on("data", (chunk: string) => {
			stderr += chunk;
		});
		const killTimer = setTimeout(() => {
			timedOut = true;
			child.kill("SIGTERM");
			setTimeout(() => {
				if (!settled) {
					child.kill("SIGKILL");
				}
			}, KILL_GRACE_MS).unref();
		}, request.timeoutMs);
		child.once("error", (error) => {
			clearTimeout(killTimer);
			if (!settled) {
				settled = true;
				reject(error);
			}
		});
		// After a kill, do not wait for `close`: an orphaned grandchild may keep the pipes open.
		child.once("exit", (exitCode, signal) => {
			if (timedOut && !settled) {
				settled = true;
				resolve({ stdout, stderr, exitCode, signal, timedOut });
			}
		});
		child.once("close", (exitCode, signal) => {
			clearTimeout(killTimer);
			if (!settled) {
				settled = true;
				resolve({ stdout, stderr, exitCode, signal, timedOut });
			}
		});
		// The child may exit before reading its stdin; that EPIPE is not an error of ours.
		child.stdin.on("error", () => {});
		child.stdin.end(request.input);
	});

/**
 * Structured completions through the local Claude Code login: one headless
 * `claude -p` subprocess per call, no tools, no session state. Usage and cost
 * come from the CLI's result envelope. A reply that is not valid JSON for the
 * schema is requested once more before the call fails.
 */
export function createClaudeCodeProvider(
	options: ClaudeCodeProviderOptions = {},
): StructuredCompletionProvider {
	const command = options.command ?? DEFAULT_CLAUDE_COMMAND;
	const timeoutMs = options.timeoutMs ?? DEFAULT_CLAUDE_TIMEOUT_MS;
	const env = buildChildEnv(options.env ?? process.env);
	const cwd = options.cwd ?? os.tmpdir();
	const retries = options.malformedOutputRetries ?? 1;
	const run = options.run ?? runCommand;

	async function complete<T>(
		request: StructuredRequest<T>,
	): Promise<StructuredCompletion<T>> {
		const startedAt = performance.now();
		const elapsed = (): number => Math.round(performance.now() - startedAt);
		const args = buildArgs(request);
		const input = flattenMessages(request.messages);
		let usage = EMPTY_USAGE;
		let costUsd: number | null = 0;
		let lastIssue = "";

		for (let call = 0; call <= retries; call += 1) {
			let result: CommandResult;
			try {
				result = await run({ command, args, input, env, cwd, timeoutMs });
			} catch (error) {
				throw toSpawnError(error, command);
			}
			if (result.timedOut) {
				throw new ProviderRequestError(
					`\`${command} -p\` (${request.role}) did not finish within ${Math.round(timeoutMs / 1000)}s and was killed.`,
					{ status: null, retryable: true },
				);
			}
			const envelope = parseEnvelope(result.stdout);
			if (!envelope) {
				throw new ProviderRequestError(
					`\`${command} -p\` ended with ${describeExit(result)} and no result envelope.${tail(result.stderr)}`,
					{ status: null, retryable: false },
				);
			}
			usage = addUsage(usage, toUsage(envelope));
			costUsd = addCost(costUsd, envelope.total_cost_usd ?? null);
			if (envelope.is_error) {
				throw toEnvelopeError(envelope, command);
			}

			const extracted = extractOutput(envelope);
			if (extracted.kind === "none") {
				const stop = envelope.stop_reason ?? null;
				const kind: ProviderOutputErrorKind =
					stop === "refusal"
						? "refusal"
						: stop === "max_tokens"
							? "max_tokens"
							: "empty";
				throw new ProviderOutputError(
					kind,
					`Model stopped with "${stop ?? "unknown"}" and returned no output.`,
					{ usage, costUsd, latencyMs: elapsed() },
				);
			}
			if (extracted.kind === "value") {
				const parsed = request.schema.safeParse(extracted.value);
				if (parsed.success) {
					return {
						output: parsed.data,
						usage,
						costUsd,
						latencyMs: elapsed(),
						model: servedModel(envelope, request.model),
						stopReason: envelope.stop_reason ?? "end_turn",
						requestId: envelope.uuid ?? envelope.session_id ?? null,
					};
				}
				lastIssue = formatIssues(parsed.error);
			} else {
				lastIssue = extracted.reason;
			}
		}

		throw new ProviderOutputError(
			"schema-mismatch",
			`Output did not match the ${request.schemaName} schema after ${retries + 1} call(s): ${lastIssue}`,
			{ usage, costUsd, latencyMs: elapsed() },
		);
	}

	return { complete };
}
