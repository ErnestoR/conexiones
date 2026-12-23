// Validates every puzzles/NNN.json against the rules in CLAUDE.md and exits
// non-zero with every issue listed. Run with `pnpm validate:puzzles`.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePuzzleFiles } from "../src/data/schema.ts";

const dir = join(import.meta.dirname, "..", "puzzles");
const names = readdirSync(dir)
	.filter((name) => name.endsWith(".json"))
	.sort();

const files = names.map((name) => {
	const text = readFileSync(join(dir, name), "utf8");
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

console.log(`✔ ${names.length} puzzle file(s) valid: ${names.join(", ")}`);
