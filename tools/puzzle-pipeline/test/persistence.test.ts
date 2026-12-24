import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../src/config.js";
import { repoPath } from "../src/persistence/output.js";
import { createJsonFile } from "../src/persistence/puzzles.js";
import { createTempDirs, snapshot } from "./helpers.js";

describe("repoPath", () => {
	it("leaves out where the repo is on this computer", () => {
		expect(repoPath(path.join(REPO_ROOT, "puzzles", "001.json"))).toBe(
			"puzzles/001.json",
		);
	});
});

describe("generation/", () => {
	it("names nobody's home folder: the repo is public", async () => {
		const files = Object.entries(
			await snapshot(path.join(REPO_ROOT, "generation")),
		);
		expect(files.length).toBeGreaterThan(0);
		// Only the files' names: their contents would give the puzzles away in a public log.
		const personal = files
			.filter(([, text]) => /[\\/](Users|home)[\\/]/.test(text))
			.map(([file]) => file);
		expect(personal).toEqual([]);
	});
});

describe("createJsonFile", () => {
	it("writes tab-indented JSON with a final newline, the format the repo's Biome check accepts", async () => {
		const dirs = await createTempDirs();
		const file = path.join(dirs.puzzlesDir, "nested", "001.json");
		await createJsonFile(file, { id: 1, words: ["Ajo", "Seda"] });
		expect(await readFile(file, "utf8")).toBe(
			'{\n\t"id": 1,\n\t"words": [\n\t\t"Ajo",\n\t\t"Seda"\n\t]\n}\n',
		);
	});

	it("refuses to overwrite and leaves no temporary file", async () => {
		const dirs = await createTempDirs();
		const file = path.join(dirs.puzzlesDir, "001.json");
		await createJsonFile(file, { id: 1 });
		await expect(createJsonFile(file, { id: 2 })).rejects.toMatchObject({
			code: "EEXIST",
		});
		expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ id: 1 });
		expect(await readdir(dirs.puzzlesDir)).toEqual(["001.json"]);
	});
});
