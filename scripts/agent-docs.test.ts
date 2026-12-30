import { existsSync, globSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

/** In characters, about 2.8 to a token. Every chat pays for the root file, and every task for the ones that it loads. */
const ROOT_LIMIT = 10_000;
const RULES_LIMIT = 5_000;

const ROOT = "CLAUDE.md";
const RULES = globSync(".claude/rules/*.md");
const read = (file: string) => readFileSync(file, "utf8");

describe("the agents' instructions", () => {
	it("stay short", () => {
		const size = read(ROOT).length;
		expect(
			size,
			`${ROOT} has ${size} characters and may have ${ROOT_LIMIT}, because every chat reads all of it. A rule about one part of the code goes in the file for that part in .claude/rules/, and what a feature does in its page in .claude/skills/verify-conexiones/features/. Or cut something: what a type, a test or the linter holds needs no rule. Do not raise the limit.`,
		).toBeLessThanOrEqual(ROOT_LIMIT);
		for (const file of RULES)
			expect(
				read(file).length,
				`${file} may have ${RULES_LIMIT} characters: cut what the code or a test says, or give a part of it a file of its own.`,
			).toBeLessThanOrEqual(RULES_LIMIT);
	});

	it.each([ROOT, ...RULES])("%s has no table", (file) => {
		expect(
			/^\s*\|/m.test(read(file)),
			`${file}: write a list. One long row changes every line of a table, and branches conflict.`,
		).toBe(false);
	});

	it.each(RULES)("%s loads with files that exist and is in the map", (file) => {
		const [, frontmatter = ""] = read(file).split(/^---$/m);
		const paths = [...frontmatter.matchAll(/^\s*- "(.+)"$/gm)].map(
			([, path = ""]) => path,
		);
		expect(
			paths,
			`${file} needs \`paths\`, or every chat loads it`,
		).not.toEqual([]);
		for (const path of paths)
			expect(globSync(path), `${file}: no file is like ${path}`).not.toEqual(
				[],
			);
		expect(read(ROOT), `${ROOT} has to say when to read ${file}`).toContain(
			`\`${basename(file)}\``,
		);
	});

	it.each([
		ROOT,
		"AGENTS.md",
		...RULES,
		...globSync(".claude/skills/verify-conexiones/**/*.md"),
	])("%s links to files that exist", (file) => {
		const links = [...read(file).matchAll(/\]\((\.{1,2}\/[^)#\s]+)/g)]
			.map(([, link = ""]) => join(dirname(file), link))
			// The example of a pull request's description.
			.filter((link) => !/ring-(before|after)\.png$/.test(link));
		expect(links.filter((link) => !existsSync(link))).toEqual([]);
	});
});
