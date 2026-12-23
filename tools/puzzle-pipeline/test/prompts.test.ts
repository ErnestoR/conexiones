import { describe, expect, it } from "vitest";
import { PACKAGE_DIR, resolveConfig } from "../src/config.js";
import {
	architectSystemPrompt,
	buildArchitectRequest,
	describeMisdirectionMinimums,
} from "../src/generation/architect.js";
import { loadDifficultyPrompt, loadPrompts } from "../src/prompts.js";
import { DIFFICULTY_TIERS } from "../src/schema/puzzle.js";
import { createTempDirs, testConfig } from "./helpers.js";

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
			context: { existingCategories: [], overusedWords: [] },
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
