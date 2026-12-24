// Validates every puzzles/NNN.json and the daily schedule next to them,
// puzzles/rotation.json, against the rules in CLAUDE.md and exits non-zero with
// every issue listed. Run with `pnpm validate:puzzles`.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
	ROTATION_FILE,
	rotationIssues,
	rotationSchema,
	unscheduledIds,
} from "../src/data/rotation.ts";
import { validatePuzzleFiles } from "../src/data/schema.ts";
import { PUZZLES_DIR, puzzleFileNames, realPuzzles } from "./puzzle-files.ts";

const names = puzzleFileNames();

const files = names.map((name) => {
	const text = readFileSync(join(PUZZLES_DIR, name), "utf8");
	try {
		return { file: name, data: JSON.parse(text) as unknown };
	} catch (error) {
		return {
			file: name,
			data: undefined,
			parseError: error instanceof Error ? error.message : String(error),
		};
	}
});

const issues = files.flatMap((entry) =>
	"parseError" in entry
		? [{ file: entry.file, message: `invalid JSON: ${entry.parseError}` }]
		: [],
);
issues.push(
	...validatePuzzleFiles(files.filter((entry) => !("parseError" in entry))),
);

const { ordinary, themed } = realPuzzles(files);
const rotation = readRotation();
issues.push(
	...("error" in rotation
		? [rotation.error]
		: rotationIssues(
				rotation.data,
				ordinary,
				themed.map(({ id }) => id),
			)
	).map((message) => ({ file: ROTATION_FILE, message })),
);

/** The schedule's JSON, or why there is none to check. */
function readRotation(): { data: unknown } | { error: string } {
	const path = join(PUZZLES_DIR, ROTATION_FILE);
	if (!existsSync(path))
		return {
			error:
				"missing. It decides each day's puzzle: bring it back with `git restore puzzles/rotation.json`, never write a new one",
		};
	try {
		return { data: JSON.parse(readFileSync(path, "utf8")) };
	} catch (error) {
		return { error: `invalid JSON: ${(error as Error).message}` };
	}
}

if (names.length === 0) {
	console.error("✖ puzzles/ contains no .json files");
	process.exit(1);
}

if (issues.length > 0) {
	console.error(`✖ ${issues.length} issue(s) in puzzle data:`);
	for (const issue of issues)
		console.error(`  ${issue.file}: ${issue.message}`);
	process.exit(1);
}

console.log(`✔ ${names.length} puzzle file(s) valid: ${names.join(", ")}`);
if ("data" in rotation) {
	const waiting = unscheduledIds(rotationSchema.parse(rotation.data), ordinary);
	console.log(
		waiting.length === 0
			? "✔ every ordinary puzzle has its days in the rotation"
			: `· no day yet for ${waiting.join(", ")}: the deploy schedules them (\`pnpm schedule:puzzles\` shows when)`,
	);
}
for (const { id, date } of themed)
	console.log(
		date
			? `✔ event: #${id} is the daily puzzle of ${date}`
			: `· #${id} has a theme but no date: it is only in the archive`,
	);
