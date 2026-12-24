import { describe, expect, it } from "vitest";
import { PACKAGE_DIR, resolveConfig } from "../src/config.js";
import {
	architectSystemPrompt,
	buildArchitectRequest,
	buildInitialTask,
	describeMisdirectionMinimums,
} from "../src/generation/architect.js";
import {
	loadDifficultyPrompt,
	loadPrompts,
	loadTilesPrompt,
} from "../src/prompts.js";
import {
	SAMPLE_ARCHITECT_OUTPUT,
	SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT,
} from "../src/provider/fixtures.js";
import { DIFFICULTY_TIERS } from "../src/schema/puzzle.js";
import { createTempDirs, NOTHING_USED, testConfig } from "./helpers.js";

describe("tier prompts", () => {
	it("ship one addendum per tier that names its tier and the difficulty to stamp", () => {
		for (const tier of DIFFICULTY_TIERS) {
			const prompt = loadDifficultyPrompt(PACKAGE_DIR, tier, "v1");
			expect(prompt.name).toBe(`difficulty.${tier}`);
			expect(prompt.text.startsWith(`# Difficulty tier: ${tier}`)).toBe(true);
			expect(prompt.text).toContain(`"difficulty": "${tier}"`);
			expect(prompt.sha256).toMatch(/^[0-9a-f]{64}$/);
		}
		const easy = loadDifficultyPrompt(PACKAGE_DIR, "easy", "v1").text;
		expect(easy).toMatch(/No letter transformations/);
		expect(easy).toMatch(/Exactly one near-miss trio/);
		const medium = loadDifficultyPrompt(PACKAGE_DIR, "medium", "v1").text;
		expect(medium).toMatch(/At most one group may rest on structural wordplay/);
		const hard = loadDifficultyPrompt(PACKAGE_DIR, "hard", "v1").text;
		expect(hard).toMatch(/apply the brief above in full/);
	});

	it("loads the addendum the configured tier selects", async () => {
		const dirs = await createTempDirs();
		const prompts = loadPrompts(
			testConfig(dirs, (raw) => {
				(raw.output as { difficulty: string }).difficulty = "medium";
			}),
		);
		expect(prompts.difficulty.name).toBe("difficulty.medium");
		expect(prompts.difficulty.version).toBe("v1");
		expect(loadPrompts(testConfig(dirs)).difficulty.name).toBe(
			"difficulty.hard",
		);
	});

	it("appends the addendum to the brief and states the tier and decoy minimums in the task", async () => {
		const dirs = await createTempDirs();
		const config = resolveConfig(JSON.parse(JSON.stringify(testConfig(dirs))), {
			packageDir: PACKAGE_DIR,
			configPath: "x.json",
			overrides: { difficulty: "easy" },
		});
		const prompts = loadPrompts(config);
		const request = buildArchitectRequest({
			role: config.roles.architect,
			prompt: prompts.architect,
			difficultyPrompt: prompts.difficulty,
			used: NOTHING_USED,
			maxReusedWords: config.validation.maxReusedWords,
			priorAttempts: [],
			output: config.output,
			misdirection: config.scoring.misdirection,
		});
		expect(request.system).toBe(
			`${prompts.architect.text}\n\n${prompts.difficulty.text}`,
		);
		expect(request.system).toBe(
			architectSystemPrompt(prompts.architect, prompts.difficulty),
		);
		expect(request.system.indexOf("# Role")).toBeLessThan(
			request.system.indexOf("# Difficulty tier: easy"),
		);
		const task = request.messages[0]?.content ?? "";
		expect(task).toContain("at the easy tier");
		expect(task).toContain('`difficulty` is "easy"');
		expect(task).toContain(
			"Decoy minimums for this tier: at least 1 near-miss, 2 ambiguous; false-group and reinterpretation optional; at least 1 decoy whose words span two or more intended groups.",
		);
	});

	it("tells the architect what reviewers turned down, and nothing when the list is empty", () => {
		const task = (rejected: { idea: string; reason: string }[]) =>
			buildInitialTask({
				used: { ...NOTHING_USED, rejected },
				maxReusedWords: 2,
				output: { language: "es-MX", difficulty: "medium", tiles: "text" },
				misdirection: {
					nearMiss: 1,
					falseGroup: 0,
					ambiguous: 1,
					reinterpretation: 0,
					crossGroup: 0,
				},
				commission: null,
			});
		expect(task([])).not.toContain("turned down");
		expect(
			task([{ idea: "Dar la ___", reason: "No se dice en México." }]),
		).toContain(
			"Ideas a reviewer turned down, with the reason (never use one, nor a close variant):\n- Dar la ___: No se dice en México.\n",
		);
	});

	it("describes the hard tier's minimums as the brief states them", () => {
		expect(
			describeMisdirectionMinimums({
				nearMiss: 2,
				falseGroup: 1,
				ambiguous: 4,
				reinterpretation: 1,
				crossGroup: 2,
			}),
		).toBe(
			"at least 2 near-miss, 1 false-group, 4 ambiguous, 1 reinterpretation; at least 2 decoys whose words span two or more intended groups",
		);
	});
});

describe("tiles addendum", () => {
	it.each(["v1", "v2"])(
		"ships tiles.pictogram.%s with the glyph, font and label rules",
		(version) => {
			const prompt = loadTilesPrompt(PACKAGE_DIR, "pictogram", version);
			expect(prompt.name).toBe("tiles.pictogram");
			expect(prompt.text.startsWith("# Tiles: pictogram")).toBe(true);
			expect(prompt.text).toMatch(/single Unicode code point/);
			expect(prompt.text).toMatch(/Noto Emoji/);
			expect(prompt.text).toMatch(/`labels`/);
			expect(prompt.text).toMatch(/through the Spanish names/);
			expect(prompt.text).toContain('"difficulty": "medium"');
		},
	);

	it("prefers expressions and double meanings of Mexico in v2, without the wordplay that v1 suggests", () => {
		const [v1, v2] = ["v1", "v2"].map(
			(version) => loadTilesPrompt(PACKAGE_DIR, "pictogram", version).text,
		);
		expect(v1).toContain("hide another word");
		expect(v2).not.toMatch(/hid(e|es|den)\b/);
		expect(v2).toContain("expression people say in Mexico");
		expect(v2).toContain("double meaning");
	});

	it("is loaded only on a pictogram run, appended after the tier addendum, and asks for labels", async () => {
		const dirs = await createTempDirs();
		expect(loadPrompts(testConfig(dirs)).tiles).toBeNull();
		const config = testConfig(dirs, (raw) => {
			(raw.output as { tiles: string }).tiles = "pictogram";
		});
		const prompts = loadPrompts(config);
		expect(prompts.tiles?.name).toBe("tiles.pictogram");
		expect(prompts.difficulty.name).toBe("difficulty.medium");
		const request = buildArchitectRequest({
			role: config.roles.architect,
			prompt: prompts.architect,
			difficultyPrompt: prompts.difficulty,
			tilesPrompt: prompts.tiles,
			used: NOTHING_USED,
			maxReusedWords: config.validation.maxReusedWords,
			priorAttempts: [],
			output: config.output,
			misdirection: config.scoring.misdirection,
		});
		expect(request.system).toBe(
			`${prompts.architect.text}\n\n${prompts.difficulty.text}\n\n${prompts.tiles?.text}`,
		);
		const task = request.messages[0]?.content ?? "";
		expect(task).toContain("at the medium tier with pictogram tiles");
		expect(task).toContain("`labels`: one entry per glyph");
		expect(task).not.toContain("natural casing");
		// The response schema demands labels of a pictogram architect.
		expect(request.schema.safeParse(SAMPLE_ARCHITECT_OUTPUT).success).toBe(
			false,
		);
		expect(
			request.schema.safeParse(SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT).success,
		).toBe(true);
	});
});
