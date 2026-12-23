import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ConfigError, PACKAGE_DIR, resolveConfig } from "../src/config.js";

function rawConfig(): Record<string, unknown> {
	return JSON.parse(
		readFileSync(path.join(PACKAGE_DIR, "config.json"), "utf8"),
	) as Record<string, unknown>;
}

describe("resolveConfig", () => {
	it("loads the shipped config.json with batch size 5", () => {
		const config = resolveConfig(rawConfig(), {
			packageDir: PACKAGE_DIR,
			configPath: "config.json",
		});
		expect(config.batchSize).toBe(5);
		expect(config.puzzlesDir).toBe(path.resolve(PACKAGE_DIR, "../../puzzles"));
		expect(config.generationDir).toBe(
			path.resolve(PACKAGE_DIR, "../../generation"),
		);
	});

	it("applies CLI overrides, with per-role models winning over --model", () => {
		const config = resolveConfig(rawConfig(), {
			packageDir: PACKAGE_DIR,
			configPath: "config.json",
			overrides: {
				batchSize: 2,
				maxAttempts: 7,
				model: "claude-sonnet-5-6",
				judgeModel: "claude-haiku-5-5",
				judgeMode: "always",
			},
		});
		expect(config.batchSize).toBe(2);
		expect(config.maxAttempts).toBe(7);
		expect(config.roles.architect.model).toBe("claude-sonnet-5-6");
		expect(config.roles.solver.model).toBe("claude-sonnet-5-6");
		expect(config.roles.judge.model).toBe("claude-haiku-5-5");
		expect(config.roles.judge.mode).toBe("always");
	});

	it("defaults provider to auto and lets the CLI override it", () => {
		const raw = rawConfig();
		expect(raw.provider).toBe("auto");
		delete raw.provider;
		const config = resolveConfig(raw, {
			packageDir: PACKAGE_DIR,
			configPath: "config.json",
		});
		expect(config.provider).toBe("auto");
		const overridden = resolveConfig(rawConfig(), {
			packageDir: PACKAGE_DIR,
			configPath: "config.json",
			overrides: { provider: "claude-code" },
		});
		expect(overridden.provider).toBe("claude-code");
		const invalid = rawConfig();
		invalid.provider = "openai";
		expect(() =>
			resolveConfig(invalid, { packageDir: PACKAGE_DIR, configPath: "x.json" }),
		).toThrow(/provider/);
	});

	it("defaults to the hard tier with the base scoring", () => {
		const config = resolveConfig(rawConfig(), {
			packageDir: PACKAGE_DIR,
			configPath: "config.json",
		});
		expect(config.output.difficulty).toBe("hard");
		expect(config.tiers.hard.promptVersion).toBe("v1");
		expect(config.scoring.weights.misdirectionQuality).toBe(20);
		expect(config.scoring.misdirection).toEqual({
			nearMiss: 2,
			falseGroup: 1,
			ambiguous: 4,
			reinterpretation: 1,
			crossGroup: 2,
		});
	});

	it("selects the tier from --difficulty and merges that tier's scoring over the base", () => {
		const easy = resolveConfig(rawConfig(), {
			packageDir: PACKAGE_DIR,
			configPath: "config.json",
			overrides: { difficulty: "easy" },
		});
		expect(easy.output.difficulty).toBe("easy");
		expect(easy.scoring.weights).toEqual({
			linguisticValidity: 25,
			solutionUniqueness: 20,
			misdirectionQuality: 10,
			categoryOriginality: 15,
			difficultyProgression: 10,
			vocabularyAccessibility: 20,
		});
		expect(easy.scoring.misdirection).toEqual({
			nearMiss: 1,
			falseGroup: 0,
			ambiguous: 2,
			reinterpretation: 0,
			crossGroup: 1,
		});
		// Untouched fields keep the base values.
		expect(easy.scoring.acceptance.minTotal).toBe(70);
		expect(easy.scoring.acceptance.minPerDimension).toEqual({
			linguisticValidity: 60,
			solutionUniqueness: 50,
			vocabularyAccessibility: 70,
			difficultyProgression: 60,
		});
		expect(easy.scoring.hardReject.alternativeCompleteSolution).toBe(true);
		const medium = resolveConfig(rawConfig(), {
			packageDir: PACKAGE_DIR,
			configPath: "config.json",
			overrides: { difficulty: "medium" },
		});
		expect(medium.output.difficulty).toBe("medium");
		expect(medium.scoring).toEqual(
			resolveConfig(rawConfig(), {
				packageDir: PACKAGE_DIR,
				configPath: "config.json",
			}).scoring,
		);
	});

	it("rejects an unknown tier in config or override", () => {
		const raw = rawConfig();
		(raw.output as { difficulty: string }).difficulty = "brutal";
		expect(() =>
			resolveConfig(raw, { packageDir: PACKAGE_DIR, configPath: "x.json" }),
		).toThrow(/output.difficulty/);
		const noTier = rawConfig();
		delete (noTier.tiers as Record<string, unknown>).medium;
		expect(() =>
			resolveConfig(noTier, { packageDir: PACKAGE_DIR, configPath: "x.json" }),
		).toThrow(/tiers.medium/);
	});

	it("rejects invalid configuration with a readable error", () => {
		const raw = rawConfig();
		raw.maxAttempts = 0;
		expect(() =>
			resolveConfig(raw, { packageDir: PACKAGE_DIR, configPath: "x.json" }),
		).toThrow(ConfigError);
		expect(() =>
			resolveConfig(raw, { packageDir: PACKAGE_DIR, configPath: "x.json" }),
		).toThrow(/maxAttempts/);
	});
});

describe("tiles", () => {
	const resolve = (
		overrides: Parameters<typeof resolveConfig>[1]["overrides"],
		patch: (raw: Record<string, unknown>) => void = () => {},
	) => {
		const raw = rawConfig();
		patch(raw);
		return resolveConfig(raw, {
			packageDir: PACKAGE_DIR,
			configPath: "config.json",
			...(overrides ? { overrides } : {}),
		});
	};

	it("default to text and leave the tier alone", () => {
		const config = resolve(undefined);
		expect(config.output.tiles).toBe("text");
		expect(config.output.difficulty).toBe("hard");
		expect(config.tiles.pictogram.promptVersion).toBe("v1");
		expect(config.pictogramCoveragePath).toBe(
			path.resolve(PACKAGE_DIR, "../../src/data/pictogram-coverage.json"),
		);
	});

	it("make a pictogram run medium, whether the tier is omitted, medium, or configured as hard", () => {
		expect(resolve({ tiles: "pictogram" }).output).toMatchObject({
			tiles: "pictogram",
			difficulty: "medium",
		});
		expect(
			resolve({ tiles: "pictogram", difficulty: "medium" }).output.difficulty,
		).toBe("medium");
		expect(
			resolve(undefined, (raw) => {
				(raw.output as { tiles: string }).tiles = "pictogram";
			}).output.difficulty,
		).toBe("medium");
		// The medium tier's scoring and addendum apply.
		expect(resolve({ tiles: "pictogram" }).scoring).toEqual(
			resolve({ difficulty: "medium" }).scoring,
		);
	});

	it("reject --tiles pictogram with any other tier", () => {
		expect(() => resolve({ tiles: "pictogram", difficulty: "hard" })).toThrow(
			/always medium.*--difficulty hard/,
		);
		expect(() => resolve({ tiles: "pictogram", difficulty: "easy" })).toThrow(
			ConfigError,
		);
	});

	it("reject an unknown tile kind or a config without the pictogram addendum", () => {
		expect(() =>
			resolve(undefined, (raw) => {
				(raw.output as { tiles: string }).tiles = "photos";
			}),
		).toThrow(/output.tiles/);
		expect(() =>
			resolve(undefined, (raw) => {
				delete raw.tiles;
			}),
		).toThrow(/tiles/);
	});
});
