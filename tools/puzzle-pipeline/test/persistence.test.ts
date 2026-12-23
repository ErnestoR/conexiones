import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { writeJsonFile } from "../src/persistence/puzzles.js";
import { createTempDirs } from "./helpers.js";

describe("writeJsonFile", () => {
	it("writes tab-indented JSON with a final newline, the format the repo's Biome check accepts", async () => {
		const dirs = await createTempDirs();
		const file = path.join(dirs.puzzlesDir, "nested", "001.json");
		await writeJsonFile(file, { id: 1, words: ["Ajo", "Seda"] });
		expect(await readFile(file, "utf8")).toBe(
			'{\n\t"id": 1,\n\t"words": [\n\t\t"Ajo",\n\t\t"Seda"\n\t]\n}\n',
		);
	});
});
