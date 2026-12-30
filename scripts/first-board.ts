// The last check of `pnpm build`: the JavaScript that a phone downloads before
// the home page shows its board, compressed as GitHub Pages sends it, against a
// limit. A normal month of puzzles fits; what does not is a surprise.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { HASHED_FOLDER, HOME_PAGE } from "../src/offline/releases.ts";

/** What a month weighs when every day has its puzzles, in KB of 1000 bytes. */
const FULL_MONTH = 86;

/** In KB. When they were set, with two full months: 158 of code, 330 in all. */
export const LIMITS = {
	/** The game's own code and its libraries. */
	code: 170,
	/** The puzzles of one month. */
	month: 100,
	/** Everything. February and March of 2027 still fit. */
	all: 520,
} as const;

export interface Script {
	/** Its file name, `puzzles-2026-12-<hash>.js`. */
	name: string;
	/** As it is sent. */
	bytes: number;
}

const kb = (bytes: number) => Math.round(bytes / 1000);
const sum = (scripts: readonly Script[]) =>
	scripts.reduce((total, { bytes }) => total + bytes, 0);

/** What the first board downloads, in a line, and what is wrong with it, each with what to do. */
export function weigh(scripts: readonly Script[]): {
	summary: string;
	issues: string[];
} {
	const months = scripts.filter(({ name }) => name.startsWith("puzzles-"));
	const code = sum(scripts) - sum(months);
	const all = sum(scripts);
	const room = Math.max(0, Math.floor((LIMITS.all - all / 1000) / FULL_MONTH));
	const issues: string[] = [];
	if (code > LIMITS.code * 1000)
		issues.push(
			`the code is ${kb(code)} KB, over its ${LIMITS.code}. Look at what your change imports: the game needs neither all of zod (\`zod/mini\` does) nor src/data/puzzleFile.ts, and a library or a list may be only for the build. If players get something worth the wait, raise LIMITS.code.`,
		);
	for (const { name, bytes } of months)
		if (bytes > LIMITS.month * 1000)
			issues.push(
				`${name} is ${kb(bytes)} KB, over the ${LIMITS.month} of a month. A full one is about ${FULL_MONTH}: see whether the game gets more of each puzzle file than it shows (\`playerSchema\` in src/data/puzzleFile.ts).`,
			);
	if (all > LIMITS.all * 1000)
		issues.push(
			`it is ${kb(all)} KB in all, over its ${LIMITS.all}, with ${months.length} months of puzzles in it. Do not raise this limit for one more month: make the game load only the months that it shows (docs/adr/0019).`,
		);
	return {
		summary: `the first board needs ${kb(all)} KB of JavaScript, of at most ${LIMITS.all}: ${kb(code)} of code and ${kb(sum(months))} of puzzles. Full months that still fit: ${room}`,
		issues,
	};
}

/** The scripts that a built page asks for before it can show anything. */
export function scriptsOf(site: string, page: string): Script[] {
	const html = readFileSync(join(site, page), "utf8");
	const names = [
		...html.matchAll(/(?:rel="modulepreload" href|src)="[^"]*\/([^"/]+\.js)"/g),
	].map(([, name]) => name as string);
	if (names.length === 0) throw new Error(`${page} asks for no script`);
	return [...new Set(names)].map((name) => {
		const script = readFileSync(join(site, HASHED_FOLDER, name));
		// GitHub's own level: the live site sends the same bytes, give or take twenty.
		return { name, bytes: gzipSync(script, { level: 5 }).length };
	});
}

if (import.meta.main) {
	const site = join(import.meta.dirname, "..", "dist", "client");
	const { summary, issues } = weigh(scriptsOf(site, HOME_PAGE));
	if (issues.length > 0) {
		console.error("✖ the first board needs too much JavaScript:");
		for (const issue of issues) console.error(`  ${issue}`);
		process.exit(1);
	}
	console.log(`✔ ${summary}`);
}
