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
