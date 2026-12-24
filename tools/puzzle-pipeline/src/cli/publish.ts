import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { formatIdList } from "../persistence/puzzles.js";

const USAGE = `Usage: pnpm publish-puzzles [options]

Stages new, changed and deleted files under puzzles/ and generation/, commits
them with a message that lists the puzzle numbers, and pushes the current branch
to the remote (never with --force). It refuses on main, which takes changes only
through a pull request. A deletion is what \`pnpm generate
--replace-all\` leaves behind when the new set is smaller than the old one.

Options:
  --remote <name>  Remote to push to (default: origin)
  --dry-run        Print the files and the git commands without running them
  -h, --help       Show this help`;

const PUZZLE_PATH = /^puzzles\/(\d{3,})\.json$/;
/** The daily schedule, which only `pnpm generate --replace-all` changes here (it empties it). */
const ROTATION_PATH = "puzzles/rotation.json";
const GENERATION_PATH = /^generation\/.+\.json$/;

export type ChangeKind = "added" | "changed" | "deleted";

export interface PublishChange {
	path: string;
	kind: ChangeKind;
}

export interface PublishPlan {
	changes: PublishChange[];
	/** The paths `git add` still has to stage; it rejects a deletion that is staged already. */
	toStage: string[];
	message: string;
}

const VERBS: [kind: ChangeKind, verb: string][] = [
	["added", "add"],
	["changed", "update"],
	["deleted", "remove"],
];

/** `feat(puzzles): add puzzles 006-010`, `... update puzzles 001-005, remove puzzles 006-008`, or a metadata-only chore. */
export function buildCommitMessage(
	puzzleIds: Partial<Record<ChangeKind, readonly number[]>>,
): string {
	const parts = VERBS.flatMap(([kind, verb]) => {
		const ids = puzzleIds[kind] ?? [];
		return ids.length === 0
			? []
			: [`${verb} puzzle${ids.length === 1 ? "" : "s"} ${formatIdList(ids)}`];
	});
	return parts.length === 0
		? "chore(generation): update puzzle generation metadata"
		: `feat(puzzles): ${parts.join(", ")}`;
}

function changeKind(status: string): ChangeKind {
	if (status.includes("D")) {
		return "deleted";
	}
	return status === "??" || status.startsWith("A") ? "added" : "changed";
}

/** Parses `git status --porcelain=v1 --no-renames` output into the publishable changes. */
export function planPublish(porcelain: string): PublishPlan {
	const kinds = new Map<string, ChangeKind>();
	const toStage: string[] = [];
	for (const line of porcelain.split("\n")) {
		const status = line.slice(0, 2);
		const filePath = line.slice(3);
		if (
			!PUZZLE_PATH.test(filePath) &&
			!GENERATION_PATH.test(filePath) &&
			filePath !== ROTATION_PATH
		) {
			continue;
		}
		// `git rm` followed by a new file with the same name is two lines: D, then ??.
		kinds.set(
			filePath,
			kinds.get(filePath) === "deleted" ? "changed" : changeKind(status),
		);
		if (status[1] !== " ") {
			toStage.push(filePath);
		}
	}
	const puzzleIds: Record<ChangeKind, number[]> = {
		added: [],
		changed: [],
		deleted: [],
	};
	for (const [filePath, kind] of kinds) {
		const id = PUZZLE_PATH.exec(filePath)?.[1];
		if (id !== undefined) {
			puzzleIds[kind].push(Number.parseInt(id, 10));
		}
	}
	return {
		changes: [...kinds].map(([path, kind]) => ({ path, kind })),
		toStage,
		message: buildCommitMessage(puzzleIds),
	};
}

/** Why nothing can be published from this branch, or null. */
export function branchProblem(branch: string): string | null {
	if (branch === "HEAD") {
		return "Detached HEAD: check out a branch before publishing.";
	}
	if (branch === "main") {
		return "main takes changes only through a pull request. Run `git switch -c <name>`, which keeps your files, and publish again.";
	}
	return null;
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
	const problem = branchProblem(branch);
	if (problem !== null) {
		console.error(problem);
		return 2;
	}
	const porcelain = git(
		[
			"status",
			"--porcelain=v1",
			"--untracked-files=all",
			"--no-renames",
			"--",
			"puzzles",
			"generation",
		],
		repoRoot,
	);
	const plan = planPublish(porcelain);
	if (plan.changes.length === 0) {
		console.log(
			"Nothing to publish: puzzles/ and generation/ have no new, changed or deleted files.",
		);
		return 0;
	}

	const commands: string[][] = [
		...(plan.toStage.length > 0 ? [["add", "--", ...plan.toStage]] : []),
		["commit", "-m", plan.message],
		["push", "-u", values.remote, branch],
	];
	console.log(`Branch: ${branch}`);
	console.log(`Files (${plan.changes.length}):`);
	for (const change of plan.changes) {
		console.log(`  ${change.kind.padEnd(7)}  ${change.path}`);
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
			: `Pushed ${branch} to ${values.remote}. Open a pull request and merge it: new puzzles get their days when main is deployed with them; an event puzzle has its own date.`,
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
