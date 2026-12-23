import { describe, expect, it } from "vitest";
import { buildCommitMessage, planPublish } from "../src/cli/publish.js";

describe("buildCommitMessage", () => {
	it("formats contiguous, scattered, single and metadata-only commits", () => {
		expect(buildCommitMessage([6, 7, 8, 9, 10])).toBe(
			"feat(puzzles): add puzzles 006-010",
		);
		expect(buildCommitMessage([9, 6, 7])).toBe(
			"feat(puzzles): add puzzles 006, 007, 009",
		);
		expect(buildCommitMessage([12])).toBe("feat(puzzles): add puzzle 012");
		expect(buildCommitMessage([])).toBe(
			"chore(generation): update puzzle generation metadata",
		);
	});
});

describe("planPublish", () => {
	it("selects puzzle and generation files from porcelain status and ignores the rest", () => {
		const porcelain = [
			"?? puzzles/006.json",
			"?? puzzles/007.json",
			" M puzzles/003.json",
			"?? generation/006.meta.json",
			"?? generation/runs/2026-12-23T04-00-00Z-ab12.json",
			"R  puzzles/old.json -> puzzles/008.json",
			"?? puzzles/README.md",
			" M tools/puzzle-pipeline/config.json",
			"",
		].join("\n");
		const plan = planPublish(porcelain);
		expect(plan.paths).toEqual([
			"puzzles/006.json",
			"puzzles/007.json",
			"puzzles/003.json",
			"generation/006.meta.json",
			"generation/runs/2026-12-23T04-00-00Z-ab12.json",
			"puzzles/008.json",
		]);
		expect(plan.puzzleIds).toEqual([6, 7, 3, 8]);
		expect(plan.message).toBe("feat(puzzles): add puzzles 003, 006, 007, 008");
	});

	it("returns an empty plan when nothing changed", () => {
		expect(planPublish("")).toEqual({
			paths: [],
			puzzleIds: [],
			message: "chore(generation): update puzzle generation metadata",
		});
	});
});
