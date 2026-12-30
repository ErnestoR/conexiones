// The last check of `pnpm build`: what a phone downloads before the home page
// shows its board, compressed as GitHub Pages sends it, against a limit. More
// months of puzzles never reach it; what does is a surprise. And no code comes
// after that.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { HASHED_FOLDER, HOME_PAGE } from "../src/offline/releases.ts";
import { DATA_DIR } from "./puzzle-files.ts";

/** What the index grows by with a month whose every day has its puzzles, in KB of 1000 bytes. */
const INDEX_MONTH = 0.9;

/** In KB. When they were set: 158 of code, 74 for the largest month, and 2 of index with two months in it. */
export const LIMITS = {
	/** The game's own code and its libraries. */
	code: 170,
	/** What is in the puzzles of one month. A page waits for one. */
	month: 100,
	/** What the calendars know of every puzzle. It is in the main script. */
	index: 25,
} as const;

/** The sizes of a build, in bytes as they are sent. */
export interface Weights {
	/** Every script that the page asks for, with the index in it. */
	scripts: number;
	index: number;
	/** Every month's file, by name. */
	months: Readonly<Record<string, number>>;
	/** The scripts that the page does not ask for, by name: a part of the code that comes later. */
	late: readonly string[];
}

const kb = (bytes: number) => Math.round(bytes / 1000);

/** What the first board downloads, in a line, and what is wrong with it, each with what to do. */
export function weigh({ scripts, index, months, late }: Weights): {
	summary: string;
	issues: string[];
} {
	const code = scripts - index;
	const largest = Math.max(0, ...Object.values(months));
	const room = Math.max(
		0,
		Math.floor((LIMITS.index - index / 1000) / INDEX_MONTH),
	);
	const issues: string[] = [];
	if (code > LIMITS.code * 1000)
		issues.push(
			`the code is ${kb(code)} KB, over its ${LIMITS.code}. Look at what your change imports: the game needs neither all of zod (\`zod/mini\` does) nor src/data/puzzleFile.ts, asks for what is in the puzzles only through src/data/months.ts, and a library or a list may be only for the build. If players get something worth the wait, raise LIMITS.code.`,
		);
	for (const [name, bytes] of Object.entries(months))
		if (bytes > LIMITS.month * 1000)
			issues.push(
				`${name} is ${kb(bytes)} KB, over the ${LIMITS.month} of a month. A full one is about 75: see whether the game gets more of each puzzle file than it shows (\`playerSchema\` in src/data/puzzleFile.ts).`,
			);
	if (index > LIMITS.index * 1000)
		issues.push(
			`the index of the puzzles is ${kb(index)} KB, over its ${LIMITS.index}. A month adds about ${INDEX_MONTH}: see whether \`cardOf\` in src/data/schema.ts has more than the lists need. If it is only the years, make the main script keep the latest ones and the calendars ask for the others (docs/adr/0023).`,
		);
	// The router loads a page again when the code of a route does not come, and in Safari's engine that takes the player back from the page they have just opened.
	if (late.length > 0)
		issues.push(
			`${late.join(", ")} would come after the page. Keep the routes in the main script (\`codeSplittingOptions\` in vite.config.ts) and import nothing with \`import()\` (docs/adr/0023).`,
		);
	return {
		summary: `the first board needs ${kb(scripts + largest)} KB at most: ${kb(code)} of code (limit ${LIMITS.code}), ${kb(largest)} for its month (${LIMITS.month}) and ${kb(index)} of index (${LIMITS.index}), which has room for ${room} more full months`,
		issues,
	};
}

/** GitHub's own level: the live site sends the same bytes, give or take twenty. */
const sent = (file: string) =>
	gzipSync(readFileSync(file), { level: 5 }).length;

/** The scripts that a built page asks for before it can show anything, by name. */
export function scriptsOf(site: string, page: string): string[] {
	const html = readFileSync(join(site, page), "utf8");
	const names = [
		...html.matchAll(/(?:rel="modulepreload" href|src)="[^"]*\/([^"/]+\.js)"/g),
	].map(([, name]) => name as string);
	if (names.length === 0) throw new Error(`${page} asks for no script`);
	return [...new Set(names)];
}

function weightsOf(site: string): Weights {
	const assets = join(site, HASHED_FOLDER);
	const months = readdirSync(assets).filter((name) => name.endsWith(".json"));
	if (months.length === 0) throw new Error("the build has no month of puzzles");
	const scripts = scriptsOf(site, HOME_PAGE);
	return {
		scripts: scripts.reduce((sum, name) => sum + sent(join(assets, name)), 0),
		index: sent(join(DATA_DIR, "index.json")),
		months: Object.fromEntries(
			months.map((name) => [name, sent(join(assets, name))]),
		),
		late: readdirSync(assets).filter(
			(name) => name.endsWith(".js") && !scripts.includes(name),
		),
	};
}

if (import.meta.main) {
	const { summary, issues } = weigh(
		weightsOf(join(import.meta.dirname, "..", "dist", "client")),
	);
	if (issues.length > 0) {
		console.error("✖ what a page downloads is not right:");
		for (const issue of issues) console.error(`  ${issue}`);
		process.exit(1);
	}
	console.log(`✔ ${summary}`);
}
