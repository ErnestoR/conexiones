import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createJsonFile } from "../src/persistence/puzzles.js";
import { createTempDirs } from "./helpers.js";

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
