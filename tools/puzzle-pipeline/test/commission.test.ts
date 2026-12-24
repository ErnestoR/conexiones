import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import {
	type Commission,
	type CommissionFlags,
	resolveCommission,
} from "../src/commission.js";
import {
	ConfigError,
	PACKAGE_DIR,
	type ResolvedConfig,
} from "../src/config.js";
import { THEMES as APP_THEMES } from "../src/game.js";
import { runBatch } from "../src/pipeline/runBatch.js";
import { loadPrompt, loadPrompts } from "../src/prompts.js";
import {
	createFixtureProvider,
	fixtureVariant,
	SAMPLE_JUDGE_OUTPUT_APPROVE,
} from "../src/provider/fixtures.js";
import { createMockProvider } from "../src/provider/mock.js";
import type { TileKind } from "../src/schema/puzzle.js";
import {
	createTempDirs,
	groupWords,
	publishedPuzzle,
	seedPuzzle,
	solverGroup,
	solverReport,
	testConfig,
	testDeps,
} from "./helpers.js";

const THEMES = {
	navidad: { name: "Navidad", subject: "Christmas in Mexico." },
	"ano-nuevo": { name: "Año Nuevo", subject: "New Year in Mexico." },
};

const EVENT: Commission = {
	subject: "Christmas in Mexico.",
	theme: { id: "navidad", name: "Navidad" },
};
const ONE_OFF: Commission = {
	subject: "The sea.",
	theme: null,
};

describe("resolveCommission", () => {
	it("is null without a theme or a subject", () => {
		expect(resolveCommission({}, THEMES)).toBeNull();
	});

	it("takes a theme's name and subject from the list", () => {
		expect(resolveCommission({ theme: "navidad" }, THEMES)).toEqual(EVENT);
	});

	it("makes an ordinary puzzle of a subject alone, and narrows a theme with it", () => {
		expect(resolveCommission({ subject: " The sea. " }, THEMES)).toEqual(
			ONE_OFF,
		);
		const both = resolveCommission(
			{ theme: "navidad", subject: "Its music" },
			THEMES,
		);
		expect(both?.theme?.id).toBe("navidad");
		expect(both?.subject).toMatch(/^Christmas in Mexico\.\n.*: Its music$/);
	});

	it.each<[string, CommissionFlags, string]>([
		["an unknown theme", { theme: "pascua" }, "navidad, ano-nuevo"],
		["an empty subject", { subject: "  " }, "--subject"],
	])("rejects %s", (_, flags, message) => {
		expect(() => resolveCommission(flags, THEMES)).toThrow(ConfigError);
		expect(() => resolveCommission(flags, THEMES)).toThrow(message);
	});

	it("knows the app's themes", () => {
		for (const [id, { name, subject }] of Object.entries(APP_THEMES))
			expect(resolveCommission({ theme: id }, APP_THEMES)).toEqual({
				subject,
				theme: { id, name },
			});
	});
});

describe("a commissioned run", () => {
	/** One puzzle whose yellow group is all the solver finds, so the judge runs too. */
	async function run(commission: Commission | null) {
		const dirs = await createTempDirs();
		const { candidate } = fixtureVariant(0);
		const words = (color: Parameters<typeof groupWords>[1]) =>
			groupWords(candidate, color);
		const mixed = [...words("green"), ...words("blue"), ...words("purple")];
		const provider = createMockProvider({
			architect: [{ output: candidate }],
			solver: [
				{
					output: solverReport(
						[
							solverGroup(words("yellow"), { estimatedDifficulty: "yellow" }),
							...[0, 1, 2].map((at) =>
								solverGroup(
									mixed.filter((_, i) => i % 3 === at),
									{ confidence: 0.2 },
								),
							),
						],
						{ complete: false },
					),
				},
			],
			judge: [{ output: SAMPLE_JUDGE_OUTPUT_APPROVE }],
		});
		const config: ResolvedConfig = { ...testConfig(dirs), commission };
		const batch = await runBatch(testDeps(provider, config), {
			count: 1,
			days: { on: "2026-12-25" },
			dryRun: false,
			runId: "run",
		});
		expect(batch.totals.accepted).toBe(1);
		const file = (dir: string, name: string) =>
			readFile(path.join(dir, name), "utf8").then(
				(text) => JSON.parse(text) as Record<string, unknown>,
			);
		const told = (role: "architect" | "solver" | "judge") =>
			provider.callsFor(role)[0]?.messages[0]?.content ?? "";
		return {
			puzzle: await file(dirs.puzzlesDir, "001.json"),
			meta: (await file(dirs.generationDir, "001.meta.json")) as {
				config: { subject: unknown };
			},
			system: provider.callsFor("architect")[0]?.system ?? "",
			told,
		};
	}

	it("stamps theme and date on the puzzle, before the words, and records the subject in the meta file", async () => {
		const { puzzle, meta } = await run(EVENT);
		expect(Object.keys(puzzle).slice(0, 6)).toEqual([
			"id",
			"language",
			"difficulty",
			"theme",
			"date",
			"words",
		]);
		expect(puzzle.theme).toBe("navidad");
		expect(puzzle.date).toBe("2026-12-25");
		expect(meta.config.subject).toEqual({
			text: EVENT.subject,
			theme: "navidad",
			promptVersion: "v1",
			promptSha256: loadPrompt(PACKAGE_DIR, "subject", "v1").sha256,
		});
	});

	it("briefs the architect and the judge on the subject; the solver learns the theme's name, like a player", async () => {
		const { system, told } = await run(EVENT);
		expect(system.indexOf("# Subject")).toBeGreaterThan(
			system.indexOf("# Difficulty tier"),
		);
		for (const role of ["architect", "judge"] as const) {
			expect(told(role)).toContain(EVENT.subject);
			expect(told(role)).toContain('Players see the theme "Navidad"');
		}
		expect(told("judge")).toContain("## Exactly one solution");
		expect(told("solver")).toContain(
			"Players see the puzzle's theme before they start: Navidad.",
		);
		expect(told("solver")).not.toContain(EVENT.subject);
	});

	it("keeps a one-off subject from the solver and off the puzzle, because players never see it", async () => {
		const { puzzle, meta, told } = await run(ONE_OFF);
		expect(puzzle).not.toHaveProperty("theme");
		expect(told("architect")).toContain(ONE_OFF.subject);
		expect(told("architect")).toContain("Players are not told the subject.");
		expect(told("solver")).not.toContain(ONE_OFF.subject);
		expect(told("solver")).not.toContain("theme");
		expect(meta.config.subject).toMatchObject({
			text: ONE_OFF.subject,
			theme: null,
		});
	});

	it("changes nothing without a commission", async () => {
		const { puzzle, meta, system, told } = await run(null);
		expect(puzzle).not.toHaveProperty("theme");
		expect(system).not.toContain("# Subject");
		expect(told("architect")).not.toContain("Subject");
		expect(told("solver")).not.toContain("theme");
		expect(told("judge")).not.toContain("## Subject");
		expect(meta.config.subject).toBeNull();
	});

	it.each<TileKind>(["text", "pictogram"])(
		"combines with %s tiles in whole --mock batches",
		async (tiles) => {
			const dirs = await createTempDirs();
			const config: ResolvedConfig = {
				...testConfig(dirs, (raw) => {
					(raw.output as { tiles: string }).tiles = tiles;
				}),
				commission: EVENT,
			};
			const batch = await runBatch(
				testDeps(createFixtureProvider(tiles), config),
				{ count: 2, dryRun: true, mock: true },
			);
			expect(batch.totals.accepted).toBe(2);
			for (const result of batch.results)
				expect(result.ok && result.puzzle).toMatchObject({
					theme: "navidad",
					tiles,
				});
			const parts = loadPrompts(config);
			expect(parts.subject?.name).toBe("subject");
			expect(parts.tiles === null).toBe(tiles === "text");
		},
	);

	it("still may not repeat an earlier puzzle", async () => {
		const dirs = await createTempDirs();
		await seedPuzzle(dirs.puzzlesDir, 1);
		const config: ResolvedConfig = { ...testConfig(dirs), commission: EVENT };
		const batch = await runBatch(
			testDeps(
				createMockProvider({
					architect: [{ output: { ...publishedPuzzle(1), language: "es-MX" } }],
					repeatLast: true,
				}),
				config,
			),
			{ count: 1, dryRun: true },
		);
		expect(batch.lines[0]?.rejectionReasons.join("\n")).toContain(
			"[category-reused]",
		);
	});
});

describe("pnpm generate", () => {
	const generate = (...args: string[]) =>
		promisify(execFile)(
			path.join(PACKAGE_DIR, "node_modules", ".bin", "tsx"),
			["src/cli/generate.ts", "--mock", ...args],
			{ cwd: PACKAGE_DIR },
		);

	it("takes --theme and --date, and makes one puzzle of a date without --count", async () => {
		const { stdout } = await generate(
			"--theme=navidad",
			"--date=2099-12-25",
			"--difficulty=medium",
		);
		expect(stdout).toContain("Theme: Navidad (prompt");
		expect(stdout).toMatch(/^\d{3} +2099-12-25 +accepted/m);
		expect(stdout).toContain("Totals: 1 accepted, 0 failed");
		expect(stdout).toContain('"theme": "navidad"');
		expect(stdout).toContain('"date": "2099-12-25"');
	});

	it("gives a batch the free days from --from, without the holidays", async () => {
		const { stdout } = await generate("--count=2", "--from=2099-12-23");
		expect(stdout).toMatch(/2099-12-23 +accepted[\s\S]*2099-12-26 +accepted/);
	});

	it("stops with the reason and no puzzle when the flags do not go together", async () => {
		await expect(generate("--theme=navidad")).rejects.toMatchObject({
			code: 2,
			stderr: expect.stringContaining("--theme needs --date"),
		});
	});
});
