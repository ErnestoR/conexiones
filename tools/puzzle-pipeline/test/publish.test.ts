import { describe, expect, it } from "vitest";
import {
	branchProblem,
	buildCommitMessage,
	planPublish,
} from "../src/cli/publish.js";

describe("buildCommitMessage", () => {
	it("formats contiguous, scattered, single and metadata-only commits", () => {
		expect(buildCommitMessage({ added: [6, 7, 8, 9, 10] })).toBe(
			"feat(puzzles): add puzzles 006-010",
		);
		expect(buildCommitMessage({ added: [9, 6, 7] })).toBe(
			"feat(puzzles): add puzzles 006, 007, 009",
		);
		expect(buildCommitMessage({ added: [12] })).toBe(
			"feat(puzzles): add puzzle 012",
		);
		expect(buildCommitMessage({})).toBe(
			"chore(generation): update puzzle generation metadata",
		);
	});

	it("names what a smaller replacement updates and removes", () => {
		expect(
			buildCommitMessage({ changed: [1, 2, 3, 4, 5], deleted: [6, 7, 8] }),
		).toBe("feat(puzzles): update puzzles 001-005, remove puzzles 006-008");
	});
});

describe("branchProblem", () => {
	it("refuses main and a detached HEAD, and no other branch", () => {
		expect(branchProblem("main")).toContain("pull request");
		expect(branchProblem("HEAD")).toContain("Detached HEAD");
		expect(branchProblem("navidad")).toBeNull();
		expect(branchProblem("fix/main-menu")).toBeNull();
	});
});

describe("planPublish", () => {
	it("selects puzzle and generation files from porcelain status and ignores the rest", () => {
		const plan = planPublish(
			[
				" M puzzles/003.json",
				" D puzzles/004.json",
				" D generation/004.meta.json",
				" M puzzles/rotation.json",
				"?? puzzles/006.json",
				"?? puzzles/007.json",
				"?? generation/006.meta.json",
				"?? generation/runs/2026-12-23T04-00-00Z-ab12.json",
				"?? puzzles/README.md",
				" M tools/puzzle-pipeline/config.json",
				"",
			].join("\n"),
		);
		expect(plan.changes).toEqual([
			{ kind: "changed", path: "puzzles/003.json" },
			{ kind: "deleted", path: "puzzles/004.json" },
			{ kind: "deleted", path: "generation/004.meta.json" },
			{ kind: "changed", path: "puzzles/rotation.json" },
			{ kind: "added", path: "puzzles/006.json" },
			{ kind: "added", path: "puzzles/007.json" },
			{ kind: "added", path: "generation/006.meta.json" },
			{
				kind: "added",
				path: "generation/runs/2026-12-23T04-00-00Z-ab12.json",
			},
		]);
		expect(plan.toStage).toEqual(plan.changes.map((change) => change.path));
		expect(plan.message).toBe(
			"feat(puzzles): add puzzles 006-007, update puzzle 003, remove puzzle 004",
		);
	});

	it("does not stage again what is staged already, which git add rejects for a deletion", () => {
		const plan = planPublish(
			[
				"D  puzzles/001.json",
				"D  puzzles/002.json",
				"A  puzzles/009.json",
				"?? puzzles/001.json",
			].join("\n"),
		);
		expect(plan.changes).toEqual([
			{ kind: "changed", path: "puzzles/001.json" },
			{ kind: "deleted", path: "puzzles/002.json" },
			{ kind: "added", path: "puzzles/009.json" },
		]);
		expect(plan.toStage).toEqual(["puzzles/001.json"]);
	});

	it("returns an empty plan when nothing changed", () => {
		expect(planPublish("")).toEqual({
			changes: [],
			toStage: [],
			message: "chore(generation): update puzzle generation metadata",
		});
	});
});
