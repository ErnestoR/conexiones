import { parseArgs } from "node:util";
import { loadConfig } from "../config.js";
import { withSaveLock } from "../persistence/lock.js";
import { repoPath } from "../persistence/output.js";
import {
	addRejectedIdea,
	rejectedIdeasPath,
} from "../persistence/rejectedIdeas.js";
import { AudienceSchema } from "../schema/puzzle.js";

const USAGE = `Usage: pnpm reject-idea "<idea>" "<reason>"

Remembers an idea that a reviewer turned down, so that the generator does not
bring it back: a category as it was written, or an idea in a few words. The
reason is short and says what is wrong with it. An idea that is already in the
list gets the new reason. \`pnpm publish-puzzles\` commits the list.

Options:
  --audience kids  The idea is wrong for kids puzzles only (default: for ordinary puzzles only)
  --config <path>  Alternative config.json
  -h, --help       Show this help`;

async function main(): Promise<number> {
	const { values, positionals } = parseArgs({
		options: {
			audience: { type: "string" },
			config: { type: "string" },
			help: { type: "boolean", short: "h", default: false },
		},
		allowPositionals: true,
		strict: true,
	});
	if (values.help) {
		console.log(USAGE);
		return 0;
	}
	const [idea = "", reason = "", ...rest] = positionals.map((text) =>
		text.trim(),
	);
	if (!idea || !reason || rest.length > 0) {
		console.error(`Give an idea and a reason, each in quotes.\n\n${USAGE}`);
		return 2;
	}
	const audience = AudienceSchema.optional().safeParse(values.audience);
	if (!audience.success) {
		console.error(`--audience can only be kids.\n\n${USAGE}`);
		return 2;
	}
	const config = loadConfig(values.config ? { configPath: values.config } : {});
	await withSaveLock(config.stagingDir, () =>
		addRejectedIdea(config.generationDir, {
			idea,
			reason,
			...(audience.data ? { audience: audience.data } : {}),
		}),
	);
	console.log(
		`Saved in ${repoPath(rejectedIdeasPath(config.generationDir))}. The next puzzle is made without it; \`pnpm publish-puzzles\` commits it.`,
	);
	return 0;
}

main()
	.then((code) => {
		process.exitCode = code;
	})
	.catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 2;
	});
