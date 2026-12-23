import { describe, expect, it } from "vitest";
import {
	canonicalGroupKey,
	canonicalPartitionKey,
	EXPECTED_SOLVED,
	isValidPartition,
	reconcile,
} from "../src/evaluation/reconcile.js";
import { SAMPLE_ARCHITECT_OUTPUT } from "../src/provider/fixtures.js";
import { shuffleBoard } from "../src/shuffle.js";
import {
	cloneCandidate,
	groupWords,
	pick,
	solverGroup,
	solverReport,
	upper,
} from "./helpers.js";

const candidate = cloneCandidate();
const groups = candidate.groups;
const board = shuffleBoard(groups, "reconcile-test");
const yellow = groupWords(candidate, "yellow");
const green = groupWords(candidate, "green");
const blue = groupWords(candidate, "blue");
const purple = groupWords(candidate, "purple");
const altA = [pick(yellow, 0), pick(yellow, 1), pick(blue, 0), pick(blue, 3)];
const altB = [pick(yellow, 2), pick(yellow, 3), pick(blue, 1), pick(blue, 2)];

describe("canonical keys", () => {
	it("ignore word order, case and group order", () => {
		expect(canonicalGroupKey(["Piano", "Hielo"])).toBe(
			canonicalGroupKey(["HIELO", "piano"]),
		);
		expect(canonicalPartitionKey([yellow, green])).toBe(
			canonicalPartitionKey([upper(green), [...yellow].reverse()]),
		);
	});

	it("validate partitions strictly", () => {
		expect(isValidPartition([yellow, green, blue, purple], board)).toBe(true);
		expect(
			isValidPartition(
				[yellow, green, blue, [...purple.slice(0, 3), "Piano"]],
				board,
			),
		).toBe(false);
		expect(isValidPartition([yellow, green, blue], board)).toBe(false);
		expect(
			isValidPartition(
				[yellow, green, blue, [...purple.slice(0, 3), "Trompeta"]],
				board,
			),
		).toBe(false);
	});
});

describe("reconcile", () => {
	it("reports an exact match regardless of order and casing", () => {
		const solver = solverReport([
			solverGroup(upper(purple), { estimatedDifficulty: "purple" }),
			solverGroup([...blue].reverse(), { estimatedDifficulty: "blue" }),
			solverGroup(upper(green), { estimatedDifficulty: "green" }),
			solverGroup(yellow, { estimatedDifficulty: "yellow" }),
		]);
		const result = reconcile(groups, board, solver);
		expect(result.status).toBe("exact");
		expect(
			result.matchedGroups.map((group) => group.difficulty).sort(),
		).toEqual(["blue", "green", "purple", "yellow"]);
		expect(result.solverSolutionIsIntended).toBe(true);
		expect(result.alternativeSolutions).toEqual([]);
	});

	it("reports a partial match and where the missed words went", () => {
		const mixedA = [...blue.slice(0, 2), ...purple.slice(0, 2)];
		const mixedB = [...blue.slice(2), ...purple.slice(2)];
		const solver = solverReport([
			solverGroup(yellow),
			solverGroup(green),
			solverGroup(mixedA, { category: "Mezcla A", confidence: 0.3 }),
			solverGroup(mixedB, { category: "Mezcla B", confidence: 0.3 }),
		]);
		const result = reconcile(groups, board, solver);
		expect(result.status).toBe("partial");
		expect(
			result.matchedGroups.map((group) => group.difficulty).sort(),
		).toEqual(["green", "yellow"]);
		expect(result.missedGroups.map((group) => group.difficulty).sort()).toEqual(
			["blue", "purple"],
		);
		const missedBlue = result.missedGroups.find(
			(group) => group.difficulty === "blue",
		);
		expect(
			missedBlue?.solverPlacement.map((placement) => placement.solverCategory),
		).toEqual(["Mezcla A", "Mezcla A", "Mezcla B", "Mezcla B"]);
	});

	it("flags the solver's own confident, complete, different partition as an alternative solution", () => {
		const solver = solverReport([
			solverGroup(altA),
			solverGroup(altB),
			solverGroup(green),
			solverGroup(purple),
		]);
		const result = reconcile(groups, board, solver);
		expect(result.status).toBe("alternative-complete-solution");
		expect(result.solverSolutionComplete).toBe(true);
		expect(result.alternativeSolutions).toHaveLength(1);
		expect(result.alternativeSolutions[0]?.source).toBe("solver-solution");
	});

	it("ignores a complete partition whose unmatched groups the solver does not trust", () => {
		const hesitant = solverReport([
			solverGroup(altA, { confidence: 0.2 }),
			solverGroup(altB, { confidence: 0.9 }),
			solverGroup(green),
			solverGroup(purple),
		]);
		expect(reconcile(groups, board, hesitant).status).toBe("partial");
		const incomplete = solverReport(
			[
				solverGroup(altA),
				solverGroup(altB),
				solverGroup(green),
				solverGroup(purple),
			],
			{
				complete: false,
			},
		);
		expect(reconcile(groups, board, incomplete).status).toBe("partial");
	});

	it("keeps only structurally valid, novel alternatives from the solver's list", () => {
		const solver = solverReport(
			[
				solverGroup(yellow),
				solverGroup(green),
				solverGroup(blue),
				solverGroup(purple),
			],
			{
				alternativeCompleteSolutions: [
					{
						groups: [yellow, green, blue, purple].map((words) => ({
							words: upper(words),
							category: "same",
						})),
						explanation: "repeats the intended partition",
					},
					{
						groups: [yellow, green, blue, [...purple.slice(0, 3), "Piano"]].map(
							(words) => ({ words, category: "x" }),
						),
						explanation: "not a partition",
					},
					{
						groups: [
							{ words: altA, category: "Instrumentos" },
							{ words: altB, category: "Otros" },
							{ words: green, category: "Deportes" },
							{ words: purple, category: "Romper" },
						],
						explanation: "a real alternative",
					},
				],
			},
		);
		const result = reconcile(groups, board, solver);
		expect(result.status).toBe("alternative-complete-solution");
		expect(result.alternativeSolutions).toHaveLength(1);
		expect(result.alternativeSolutions[0]?.source).toBe("solver-alternative");
		expect(result.discardedAlternatives).toBe(2);
	});

	it("warns about groups the tier expected the solver to find, and never on an exact solve", () => {
		const exact = solverReport([
			solverGroup(yellow),
			solverGroup(green),
			solverGroup(blue),
			solverGroup(purple),
		]);
		for (const tier of ["easy", "medium", "hard"] as const) {
			const result = reconcile(groups, board, exact, { tier });
			expect(result.expectedMisses).toEqual([]);
			expect(result.warnings).toEqual([]);
		}
		const purpleMissed = solverReport(
			[
				solverGroup(yellow),
				solverGroup(green),
				solverGroup(blue),
				solverGroup([...purple.slice(0, 3), pick(blue, 0)], {
					confidence: 0.2,
				}),
			],
			{ complete: false },
		);
		expect(EXPECTED_SOLVED.hard).toEqual(["yellow"]);
		const hard = reconcile(groups, board, purpleMissed, { tier: "hard" });
		expect(hard.status).toBe("partial");
		expect(hard.expectedMisses).toEqual([]);
		expect(hard.warnings).toEqual([]);
		const medium = reconcile(groups, board, purpleMissed, { tier: "medium" });
		expect(medium.expectedMisses).toEqual([]);
		const easy = reconcile(groups, board, purpleMissed, { tier: "easy" });
		expect(easy.status).toBe("partial");
		expect(easy.expectedMisses).toEqual(["purple"]);
		expect(easy.warnings).toEqual([
			expect.stringMatching(
				/^Tier easy: the blind solver did not find the purple group "Romper el ___"/,
			),
		]);
		// Without options the tier is hard, as every caller before tiers existed assumed.
		expect(reconcile(groups, board, purpleMissed).warnings).toEqual([]);
	});

	it("reports unsolved boards", () => {
		const solver = solverReport(
			[
				solverGroup(board.slice(0, 4)),
				solverGroup(board.slice(4, 8)),
				solverGroup(board.slice(8, 12)),
				solverGroup(board.slice(12, 16)),
			],
			{ complete: false },
		);
		const result = reconcile(groups, board, solver);
		expect(result.status).toBe("unsolved");
		expect(result.matchedGroups).toEqual([]);
		expect(result.missedGroups).toHaveLength(4);
	});

	it("maps linguistic flags onto intended groups", () => {
		const solver = solverReport(
			[
				solverGroup(yellow),
				solverGroup(green),
				solverGroup(blue),
				solverGroup(purple),
			],
			{
				invalidCategories: [
					{
						words: upper(purple),
						category: "Romper el ___",
						reason: "«romper el molde» no es natural",
					},
				],
				obscureWords: [{ word: "ACORDEÓN", reason: "poco común" }],
				unnaturalExpressions: [
					{ words: ["RÉCORD", "MOLDE"], reason: "forzado" },
				],
			},
		);
		const result = reconcile(groups, board, solver);
		expect(result.status).toBe("linguistically-invalid");
		expect(
			result.linguisticFlags.map((flag) => [flag.kind, flag.difficulty]),
		).toEqual([
			["invalid-category", "purple"],
			["unnatural-expression", "purple"],
			["obscure-word", "blue"],
		]);
	});

	it("does not downgrade an exact solve for obscure-word notes alone", () => {
		const solver = solverReport(
			[
				solverGroup(yellow),
				solverGroup(green),
				solverGroup(blue),
				solverGroup(purple),
			],
			{
				obscureWords: [{ word: "ACORDEÓN", reason: "poco común" }],
			},
		);
		expect(
			reconcile(SAMPLE_ARCHITECT_OUTPUT.groups, board, solver).status,
		).toBe("exact");
	});
});
