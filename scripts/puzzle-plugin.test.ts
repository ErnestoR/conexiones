import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testPuzzle } from "~/game/fixtures";
import { puzzleFiles } from "./puzzle-plugin";

let site = "";
beforeEach(async () => {
	site = await mkdtemp(join(tmpdir(), "conexiones-"));
	await mkdir(join(site, "puzzles"));
});
afterEach(() => rm(site, { recursive: true, force: true }));

/** Builds an app that is nothing but this puzzle, and returns what the app gets. */
async function built(puzzle: object): Promise<unknown> {
	const file = join(site, "puzzles", "001.json");
	await writeFile(file, JSON.stringify(puzzle));
	await build({
		root: site,
		configFile: false,
		logLevel: "silent",
		plugins: [puzzleFiles()],
		build: { lib: { entry: file, formats: ["es"], fileName: () => "app.mjs" } },
	});
	return (await import(join(site, "dist", "app.mjs"))).default;
}

describe("the build", () => {
	it("takes a sound puzzle, and says that one without `tiles` has words", async () => {
		const { tiles: _, ...file } = testPuzzle;
		expect(await built(file)).toMatchObject({ id: 1, tiles: "text" });
	});

	it.each([
		["a group without a clue", { groups: [{}, {}, {}, {}] }, "no clue"],
		["a word twice", { words: Array(16).fill("Rojo") }, "more than once"],
		["another puzzle's number", { id: 2 }, "does not match file name"],
	])("stops at %s", async (_, broken, message) => {
		await expect(built({ ...testPuzzle, ...broken })).rejects.toThrow(
			new RegExp(`puzzles/001.json: .*${message}`),
		);
	});
});
