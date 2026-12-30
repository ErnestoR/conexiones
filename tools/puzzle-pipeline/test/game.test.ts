import { readdirSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as clues from "../../../src/data/clues.ts";
import * as pictograms from "../../../src/data/pictograms.ts";
import * as puzzleFile from "../../../src/data/puzzleFile.ts";
import * as schema from "../../../src/data/schema.ts";
import * as themes from "../../../src/data/themes.ts";
import { PACKAGE_DIR } from "../src/config.js";
import { readExistingPuzzles } from "../src/persistence/puzzles.js";
import { runBatch } from "../src/pipeline/runBatch.js";
import {
	createFixtureProvider,
	SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT,
} from "../src/provider/fixtures.js";
import type { ArchitectOutput, TileKind } from "../src/schema/puzzle.js";
import { canonicalizeCandidate } from "../src/validation/canonicalize.js";
import { validateStructure } from "../src/validation/structural.js";
import {
	cloneCandidate,
	createTempDirs,
	groupAt,
	pick,
	publishedPuzzle,
	testConfig,
	testDeps,
} from "./helpers.js";

describe("the game's rules have one copy", () => {
	const srcDir = path.join(PACKAGE_DIR, "src");
	const sources = readdirSync(srcDir, { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(".ts"))
		.map((file) => ({
			file,
			text: readFileSync(path.join(srcDir, file), "utf8"),
		}));
	/** `file: match` for every source file where the pattern is found. */
	const found = (pattern: RegExp) =>
		sources.flatMap(({ file, text }) => {
			const match = pattern.exec(text);
			return match ? [`${file}: ${match[0]}`] : [];
		});

	it("reaches into the app in src/game.ts only", () => {
		const files = found(/(\.\.\/)+src\//).map((line) => line.split(":")[0]);
		expect(files).toEqual(["game.ts"]);
	});

	it("declares nothing that the app exports", () => {
		const names = Object.keys({
			...clues,
			...pictograms,
			...puzzleFile,
			...schema,
			...themes,
		}).join("|");
		expect(
			found(new RegExp(`\\b(const|let|function|class) (${names})\\b`)),
		).toEqual([]);
	});

	// A copy under another name still has to do this somehow.
	it.each([
		["tells pictograms apart", /Extended_Pictographic/],
		["strips presentation selectors", /\\uFE0[EF]/i],
		["strips accents", /"NFD"/],
		["knows the placeholder numbers", /[=<>] *(900|999)\b/],
	])("nowhere else %s", (_, pattern) => {
		expect(found(pattern)).toEqual([]);
	});
});

describe("what the game would refuse", () => {
	const issuesOf = (candidate: ArchitectOutput, tiles: TileKind = "text") =>
		validateStructure(canonicalizeCandidate(candidate, tiles), { tiles })
			.issues;

	it.each<[string, (candidate: ArchitectOutput) => void, string]>([
		[
			"categories that differ only by an accent",
			(candidate) => {
				groupAt(candidate, 0).category = "Música";
				groupAt(candidate, 1).category = "Musica";
			},
			'[category-repeated] Category "Música" is used by more than one group.',
		],
		[
			"a group without an explanation",
			(candidate) => {
				groupAt(candidate, 1).explanation = " ";
			},
			"[game-rule] the green group's explanation: ",
		],
		[
			"a decoy without words",
			(candidate) => {
				pick(candidate.misdirections, 0).words = [];
			},
			"[game-rule] misdirections.0.words: ",
		],
	])("is no candidate either: %s", (_, change, message) => {
		const candidate = cloneCandidate();
		change(candidate);
		const issues = issuesOf(candidate);
		expect(issues).toHaveLength(1);
		expect(`[${issues[0]?.code}] ${issues[0]?.message}`).toContain(message);
	});

	it("is no candidate either: glyph names that differ only by an accent", () => {
		const candidate = structuredClone(SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT);
		const [first, second] = candidate.labels ?? [];
		if (first && second) {
			first.label = "papá";
			second.label = "papa";
		}
		expect(issuesOf(candidate, "pictogram").map(({ code }) => code)).toEqual([
			"label-repeated",
		]);
	});

	it.each(schema.TILE_KINDS)(
		"is never written: the game accepts the %s puzzles of a run",
		async (tiles) => {
			const dirs = await createTempDirs();
			const config = testConfig(dirs, (raw) => {
				raw.output = { language: "es-MX", difficulty: "medium", tiles };
			});
			const event = {
				subject: "Christmas in Mexico.",
				theme: { id: "navidad", name: "Navidad" },
			};
			const batch = await runBatch(
				testDeps(createFixtureProvider(tiles), {
					...config,
					commission: event,
				}),
				{ count: 1, dryRun: false, days: { on: "2030-12-25" } },
			);
			expect(batch.totals.accepted).toBe(1);
			const data: unknown = JSON.parse(
				readFileSync(path.join(dirs.puzzlesDir, "001.json"), "utf8"),
			);
			expect(
				puzzleFile.validatePuzzleFiles([{ file: "001.json", data }]),
			).toEqual([]);
		},
	);
});

describe("what the game accepts", () => {
	it("counts as an earlier puzzle, whatever its decoys are called", async () => {
		const dirs = await createTempDirs();
		const puzzle = publishedPuzzle(1);
		for (const decoy of puzzle.misdirections) decoy.type = "otro";
		await mkdir(dirs.puzzlesDir);
		await writeFile(
			path.join(dirs.puzzlesDir, "001.json"),
			JSON.stringify(puzzle),
		);
		const { puzzles, warnings } = await readExistingPuzzles(dirs.puzzlesDir);
		expect(warnings).toEqual([]);
		expect(puzzles.map(({ id }) => id)).toEqual([1]);
	});
});
