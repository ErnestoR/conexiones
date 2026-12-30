// Validates every puzzles/NNN.json against the rules in src/data/puzzleFile.ts,
// their dates included, and exits non-zero with every issue listed. Run with
// `pnpm validate:puzzles`; `pnpm schedule:puzzles` prints the calendar.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePuzzleFiles } from "../src/data/puzzleFile.ts";
import { PUZZLES_DIR, puzzleFileNames } from "./puzzle-files.ts";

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

console.log(
	`✔ ${names.length} puzzle file(s) valid, one of each type a day at most: ${names.join(", ")}`,
);
