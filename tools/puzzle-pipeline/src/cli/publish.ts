import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const USAGE = `Usage: pnpm publish-puzzles [options]

Stages new or changed files under puzzles/ and generation/, commits them with a
message that lists the puzzle numbers, and pushes the current branch to the
remote (never with --force).

Options:
  --remote <name>  Remote to push to (default: origin)
  --dry-run        Print the git commands without running them
  -h, --help       Show this help`;

const PUZZLE_PATH = /^puzzles\/(\d{3,})\.json$/;
const GENERATION_PATH = /^generation\/.+\.json$/;

export interface PublishPlan {
	paths: string[];
	puzzleIds: number[];
	message: string;
}

function formatId(id: number): string {
	return String(id).padStart(3, "0");
}

/** `feat(puzzles): add puzzles 006-010`, `... add puzzles 006, 007, 009`, or a metadata-only chore. */
export function buildCommitMessage(puzzleIds: readonly number[]): string {
	const ids = [...new Set(puzzleIds)].sort((a, b) => a - b);
	if (ids.length === 0) {
		return "chore(generation): update puzzle generation metadata";
	}
	if (ids.length === 1) {
		return `feat(puzzles): add puzzle ${formatId(ids[0] ?? 0)}`;
	}
	const first = ids[0] ?? 0;
	const last = ids[ids.length - 1] ?? 0;
	const contiguous = last - first === ids.length - 1;
	const list = contiguous
		? `${formatId(first)}-${formatId(last)}`
		: ids.map(formatId).join(", ");
	return `feat(puzzles): add puzzles ${list}`;
}

/** Parses `git status --porcelain=v1` output into the publishable paths. */
export function planPublish(porcelain: string): PublishPlan {
	const paths: string[] = [];
	const puzzleIds: number[] = [];
	for (const rawLine of porcelain.split("\n")) {
		if (rawLine.trim().length === 0) {
			continue;
		}
		let filePath = rawLine.slice(3);
		const renameIndex = filePath.indexOf(" -> ");
		if (renameIndex >= 0) {
			filePath = filePath.slice(renameIndex + 4);
		}
		const puzzleMatch = PUZZLE_PATH.exec(filePath);
		if (puzzleMatch?.[1] !== undefined) {
			paths.push(filePath);
			puzzleIds.push(Number.parseInt(puzzleMatch[1], 10));
		} else if (GENERATION_PATH.test(filePath)) {
			paths.push(filePath);
		}
	}
	return { paths, puzzleIds, message: buildCommitMessage(puzzleIds) };
}

function git(args: readonly string[], cwd: string): string {
	return execFileSync("git", [...args], {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "inherit"],
	});
}

function main(): number {
	const { values } = parseArgs({
		options: {
			remote: { type: "string", default: "origin" },
			"dry-run": { type: "boolean", default: false },
			help: { type: "boolean", short: "h", default: false },
		},
		strict: true,
	});
	if (values.help) {
		console.log(USAGE);
		return 0;
	}
	const repoRoot = git(["rev-parse", "--show-toplevel"], process.cwd()).trim();
	const branch = git(["rev-parse", "--abbrev-ref", "HEAD"], repoRoot).trim();
	if (branch === "HEAD") {
		console.error("Detached HEAD: check out a branch before publishing.");
		return 2;
	}
	const porcelain = git(
		[
			"status",
			"--porcelain=v1",
			"--untracked-files=all",
			"--",
			"puzzles",
			"generation",
		],
		repoRoot,
	);
	const plan = planPublish(porcelain);
	if (plan.paths.length === 0) {
		console.log(
			"Nothing to publish: puzzles/ and generation/ have no new or changed files.",
		);
		return 0;
	}

	const commands: string[][] = [
		["add", "--", ...plan.paths],
		["commit", "-m", plan.message],
		["push", "-u", values.remote, branch],
	];
	console.log(`Branch: ${branch}`);
	console.log(`Files (${plan.paths.length}):`);
	for (const filePath of plan.paths) {
		console.log(`  ${filePath}`);
	}
	for (const command of commands) {
		const shown = `git ${command.map((part) => (part.includes(" ") ? JSON.stringify(part) : part)).join(" ")}`;
		console.log(values["dry-run"] ? `[dry-run] ${shown}` : `$ ${shown}`);
		if (!values["dry-run"]) {
			const output = git(command, repoRoot);
			if (output.trim().length > 0) {
				console.log(output.trimEnd());
			}
		}
	}
	console.log(
		values["dry-run"]
			? "Dry run: no git command was executed."
			: `Pushed ${branch} to ${values.remote}.`,
	);
	return 0;
}

if (process.argv[1] && /publish\.(ts|js)$/.test(process.argv[1])) {
	try {
		process.exitCode = main();
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 2;
	}
}
