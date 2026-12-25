import { describe, expect, it } from "vitest";
import type { MisdirectionExpectations, ScoringConfig } from "../src/config.js";
import { reconcile } from "../src/evaluation/reconcile.js";
import {
	scoreCandidate,
	scoreCategoryOriginality,
	scoreMisdirectionQuality,
} from "../src/evaluation/scoring.js";
import { buildEditorialFeedback } from "../src/generation/feedback.js";
import {
	fixtureVariant,
	SAMPLE_JUDGE_OUTPUT_APPROVE,
	SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT,
	SAMPLE_SOLVER_OUTPUT_EXACT,
} from "../src/provider/fixtures.js";
import type { JudgeOutput } from "../src/schema/judge.js";
import type { TileKind } from "../src/schema/puzzle.js";
import { shuffleBoard } from "../src/shuffle.js";
import {
	cloneCandidate,
	groupAt,
	groupWords,
	pick,
	solverGroup,
	solverReport,
} from "./helpers.js";

const candidate = cloneCandidate();
const board = shuffleBoard(candidate.groups, "scoring-test");
const yellow = groupWords(candidate, "yellow");
const green = groupWords(candidate, "green");
const blue = groupWords(candidate, "blue");
const purple = groupWords(candidate, "purple");

const baseConfig: ScoringConfig = {
	weights: {
		linguisticValidity: 25,
		solutionUniqueness: 20,
		misdirectionQuality: 20,
		categoryOriginality: 15,
		difficultyProgression: 10,
		vocabularyAccessibility: 10,
	},
	misdirection: {
		nearMiss: 2,
		falseGroup: 1,
		ambiguous: 4,
		reinterpretation: 1,
		crossGroup: 2,
	},
	acceptance: {
		minTotal: 70,
		minPerDimension: { linguisticValidity: 60, solutionUniqueness: 50 },
	},
	hardReject: {
		alternativeCompleteSolution: true,
		invalidCategory: true,
		inconsistentTransformation: true,
		expectedMiss: false,
		trustSolverFlagsWithoutJudge: true,
	},
};

const alternativeSolver = solverReport([
	solverGroup([pick(yellow, 0), pick(yellow, 1), pick(blue, 0), pick(blue, 3)]),
	solverGroup([pick(yellow, 2), pick(yellow, 3), pick(blue, 1), pick(blue, 2)]),
	solverGroup(green),
	solverGroup(purple),
]);

function score(options: {
	solver?: typeof SAMPLE_SOLVER_OUTPUT_EXACT;
	judge?: JudgeOutput | null;
	config?: ScoringConfig;
}) {
	const solver = options.solver ?? SAMPLE_SOLVER_OUTPUT_EXACT;
	return scoreCandidate({
		candidate,
		reconciliation: reconcile(candidate.groups, board, solver),
		solver,
		judge: options.judge ?? null,
		config: options.config ?? baseConfig,
	});
}

describe("scoreCandidate", () => {
	it("accepts an exact solve with clean language", () => {
		const result = score({});
		expect(result.hardRejects).toEqual([]);
		expect(result.dimensions.solutionUniqueness).toBe(100);
		expect(result.total).toBeGreaterThanOrEqual(70);
		expect(result.accepted).toBe(true);
	});

	it("hard-rejects an alternative complete solution confirmed by the judge", () => {
		const judge: JudgeOutput = {
			...SAMPLE_JUDGE_OUTPUT_APPROVE,
			alternativeSolutionConfirmed: true,
		};
		const result = score({ solver: alternativeSolver, judge });
		expect(result.hardRejects.map((reject) => reject.code)).toEqual([
			"alternative-complete-solution",
		]);
		expect(result.dimensions.solutionUniqueness).toBe(0);
		expect(result.accepted).toBe(false);
	});

	it("hard-rejects a second solution that only the judge found, and the retry hears which", () => {
		const second = {
			groups: alternativeSolver.solution.map(({ words }) => words),
			explanation: "Both halves are instruments.",
		};
		for (const [listed, detail] of [
			[
				[second],
				`Both halves are instruments.: [${second.groups[0]?.join(", ")}]`,
			],
			[[], "The judge confirmed a second solution without listing it."],
		] as const) {
			const judge: JudgeOutput = {
				...SAMPLE_JUDGE_OUTPUT_APPROVE,
				alternativeSolutionConfirmed: true,
				confirmedAlternativeSolutions: [...listed],
			};
			const result = score({ judge });
			expect(result.accepted).toBe(false);
			expect(result.dimensions.solutionUniqueness).toBe(0);
			expect(result.hardRejects.map((reject) => reject.code)).toEqual([
				"alternative-complete-solution",
			]);
			expect(
				buildEditorialFeedback({
					candidate,
					reconciliation: reconcile(
						candidate.groups,
						board,
						SAMPLE_SOLVER_OUTPUT_EXACT,
					),
					solver: SAMPLE_SOLVER_OUTPUT_EXACT,
					judge,
					score: result,
					minTotal: 70,
					misdirection: baseConfig.misdirection,
				}),
			).toContain(detail);
		}
	});

	/** The verdict on the sample that the solver solved whole, when the judge confirms these solutions. */
	function listing(tiles: TileKind, ...listed: string[][][]) {
		const { candidate, solver } = fixtureVariant(0, tiles);
		return scoreCandidate({
			candidate,
			solver,
			reconciliation: reconcile(candidate.groups, candidate.words, solver),
			judge: {
				...SAMPLE_JUDGE_OUTPUT_APPROVE,
				alternativeSolutionConfirmed: true,
				confirmedAlternativeSolutions: listed.map((groups) => ({
					groups,
					explanation: "Otra",
				})),
			},
			config: baseConfig,
		});
	}
	const plain = (word: string) =>
		word.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
	const nameOf = (glyph: string) =>
		SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT.labels?.find(
			(entry) => entry.glyph === glyph,
		)?.label ?? glyph;

	it.each<[string, TileKind, (entry: string) => string]>([
		["as it is", "text", (word) => word],
		["in uppercase", "text", (word) => word.toLocaleUpperCase("es-MX")],
		["without accents", "text", plain],
		["the glyph", "pictogram", (glyph) => glyph],
		["with a selector", "pictogram", (glyph) => `${glyph}\ufe0f`],
		["the name", "pictogram", nameOf],
		["the name without accents", "pictogram", (glyph) => plain(nameOf(glyph))],
		["glyph and name", "pictogram", (glyph) => `${glyph} ${nameOf(glyph)}`],
	])(
		"tells a second solution of the judge from the intended one, each entry %s (%s)",
		(_, tiles, spell) => {
			const intended = fixtureVariant(0, tiles).candidate.groups.map(
				({ words }) => words,
			) as [string[], string[], string[], string[]];
			const [first, second, ...rest] = intended;
			const other = [
				[...first.slice(0, 3), second[3] as string],
				[...second.slice(0, 3), first[3] as string],
				...rest,
			];
			const spelled = (groups: string[][]) =>
				groups.map((words) => words.map(spell));

			const same = listing(tiles, spelled([...intended].reverse()));
			expect(same.hardRejects).toEqual([]);
			expect(same.dimensions.solutionUniqueness).toBe(100);
			expect(same.accepted).toBe(true);

			// A real one next to it counts, once, and in the board's spelling.
			const result = listing(
				tiles,
				spelled(intended),
				spelled(other),
				[...other].reverse(),
			);
			expect(result.accepted).toBe(false);
			expect(result.hardRejects).toEqual([
				{
					code: "alternative-complete-solution",
					detail: `The judge found a second solution. Otra: ${other.map((words) => `[${words.join(", ")}]`).join(" | ")}`,
				},
			]);
		},
	);

	it("believes the judge when what it lists cannot be matched to the board", () => {
		for (const groups of [
			[yellow, green, blue, [...purple.slice(0, 3), "Ajeno"]],
			[yellow, green],
		]) {
			const result = listing("text", groups);
			expect(result.accepted).toBe(false);
			expect(result.hardRejects).toHaveLength(1);
		}
	});

	it("tells the retry the judge's second solution also when the solver proposed another", () => {
		const [first, second, third, fourth] = alternativeSolver.solution.map(
			({ words }) => words,
		) as [string[], string[], string[], string[]];
		const own = [
			first,
			second,
			[...third.slice(0, 3), fourth[3] as string],
			[...fourth.slice(0, 3), third[3] as string],
		];
		const details = (groups: string[][]) =>
			score({
				solver: alternativeSolver,
				judge: {
					...SAMPLE_JUDGE_OUTPUT_APPROVE,
					alternativeSolutionConfirmed: true,
					confirmedAlternativeSolutions: [{ groups, explanation: "Otra" }],
				},
			}).hardRejects.map(({ detail }) => detail);
		expect(details(own)).toEqual([
			expect.stringContaining("The solver's own complete solution"),
			`The judge found a second solution. Otra: ${own.map((words) => `[${words.join(", ")}]`).join(" | ")}`,
		]);
		// The solver's own again is said once.
		expect(details([fourth, third, second, first])).toHaveLength(1);
	});

	it("does not hard-reject an alternative the judge rejects, but caps uniqueness", () => {
		const result = score({
			solver: alternativeSolver,
			judge: SAMPLE_JUDGE_OUTPUT_APPROVE,
		});
		expect(result.hardRejects).toEqual([]);
		expect(result.dimensions.solutionUniqueness).toBeLessThanOrEqual(70);
	});

	it("trusts the solver's alternative when no judge ran and the config says so", () => {
		expect(
			score({ solver: alternativeSolver }).hardRejects.map(
				(reject) => reject.code,
			),
		).toContain("alternative-complete-solution");
		const lenient: ScoringConfig = {
			...baseConfig,
			hardReject: {
				...baseConfig.hardReject,
				trustSolverFlagsWithoutJudge: false,
			},
		};
		expect(
			score({ solver: alternativeSolver, config: lenient }).hardRejects,
		).toEqual([]);
	});

	it("hard-rejects invalid categories and inconsistent transformations confirmed by the judge", () => {
		const judge: JudgeOutput = {
			...SAMPLE_JUDGE_OUTPUT_APPROVE,
			invalidCategories: [
				{ difficulty: "purple", reason: "expresión inventada" },
			],
			inconsistentTransformations: [
				{ difficulty: "blue", reason: "una palabra no sigue la regla" },
			],
		};
		const result = score({ judge });
		expect(result.hardRejects.map((reject) => reject.code).sort()).toEqual([
			"inconsistent-transformation",
			"invalid-category",
		]);
		expect(result.accepted).toBe(false);
	});

	it("hard-rejects solver-flagged invalid expressions without a judge", () => {
		const solver = solverReport(
			[
				solverGroup(yellow),
				solverGroup(green),
				solverGroup(blue),
				solverGroup(purple),
			],
			{
				unnaturalExpressions: [{ words: ["MOLDE"], reason: "no se dice" }],
			},
		);
		const result = score({ solver });
		expect(result.hardRejects.map((reject) => reject.code)).toEqual([
			"invalid-expression",
		]);
	});

	it("rejects below the configurable total and per-dimension thresholds", () => {
		const strict: ScoringConfig = {
			...baseConfig,
			acceptance: {
				minTotal: 99,
				minPerDimension: { categoryOriginality: 100 },
			},
		};
		const result = score({
			config: strict,
			judge: SAMPLE_JUDGE_OUTPUT_APPROVE,
		});
		expect(result.accepted).toBe(false);
		expect(
			result.belowThreshold.some((entry) => entry.startsWith("total")),
		).toBe(true);
		expect(
			result.belowThreshold.some((entry) =>
				entry.startsWith("categoryOriginality"),
			),
		).toBe(true);
	});

	it("weights are configurable and change the total", () => {
		const partialSolver = solverReport([
			solverGroup(yellow),
			solverGroup(green),
			solverGroup([...blue.slice(0, 2), ...purple.slice(0, 2)], {
				confidence: 0.3,
			}),
			solverGroup([...blue.slice(2), ...purple.slice(2)], { confidence: 0.3 }),
		]);
		const uniquenessHeavy: ScoringConfig = {
			...baseConfig,
			weights: {
				...baseConfig.weights,
				solutionUniqueness: 90,
				linguisticValidity: 1,
			},
		};
		const normal = score({ solver: partialSolver });
		const heavy = score({ solver: partialSolver, config: uniquenessHeavy });
		expect(heavy.total).not.toBe(normal.total);
		expect(heavy.total).toBeLessThan(normal.total);
	});

	it("lets the judge override heuristic dimensions except uniqueness", () => {
		const result = score({ judge: SAMPLE_JUDGE_OUTPUT_APPROVE });
		expect(result.sources.misdirectionQuality).toBe("judge");
		expect(result.dimensions.misdirectionQuality).toBe(78);
		expect(result.sources.solutionUniqueness).toBe("heuristic");
		expect(result.dimensions.solutionUniqueness).toBe(100);
	});

	it("penalizes the brief's own example categories", () => {
		const copied = structuredClone(candidate);
		groupAt(copied, 3).category = "Lengua de gato";
		expect(scoreCategoryOriginality(copied)).toBe(
			scoreCategoryOriginality(candidate) - 25,
		);
	});

	it("scores misdirection coverage from the declared decoys", () => {
		expect(scoreMisdirectionQuality(candidate, baseConfig.misdirection)).toBe(
			100,
		);
		const bare = { ...candidate, misdirections: [] };
		expect(scoreMisdirectionQuality(bare, baseConfig.misdirection)).toBe(0);
	});

	it("scores misdirection against the tier's expectations", () => {
		const easy: MisdirectionExpectations = {
			nearMiss: 1,
			falseGroup: 0,
			ambiguous: 2,
			reinterpretation: 0,
			crossGroup: 1,
		};
		// One near-miss trio spanning two groups and two ambiguous words: complete for easy, thin for hard.
		const light = {
			...candidate,
			misdirections: candidate.misdirections.filter(
				(entry, index) =>
					(entry.type === "near-miss" && index === 0) ||
					(entry.type === "ambiguous" &&
						["Piano", "Récord"].includes(entry.words[0] ?? "")),
			),
		};
		expect(light.misdirections).toHaveLength(3);
		expect(scoreMisdirectionQuality(light, easy)).toBe(100);
		expect(
			scoreMisdirectionQuality(light, baseConfig.misdirection),
		).toBeLessThan(50);
		// Extra decoys beyond the expectation earn nothing more.
		expect(scoreMisdirectionQuality(candidate, easy)).toBe(100);
		const none: MisdirectionExpectations = {
			nearMiss: 0,
			falseGroup: 0,
			ambiguous: 0,
			reinterpretation: 0,
			crossGroup: 0,
		};
		expect(scoreMisdirectionQuality(bareOf(candidate), none)).toBe(100);
	});

	it("penalizes difficulty progression for groups the tier expected the solver to find", () => {
		const purpleMissed = solverReport([
			solverGroup(yellow, { estimatedDifficulty: "yellow" }),
			solverGroup(green, { estimatedDifficulty: "green" }),
			solverGroup(blue, { estimatedDifficulty: "blue" }),
			solverGroup([...purple].reverse(), { confidence: 0.2 }),
		]);
		// The solver's fourth group is the purple set in another order, so match it by hand.
		const hard = reconcile(candidate.groups, board, purpleMissed, {
			tier: "hard",
		});
		const easy = reconcile(candidate.groups, board, purpleMissed, {
			tier: "easy",
		});
		expect(hard.expectedMisses).toEqual([]);
		expect(easy.expectedMisses).toEqual([]);
		const hesitant = solverReport(
			[
				solverGroup(yellow, { estimatedDifficulty: "yellow" }),
				solverGroup(green, { estimatedDifficulty: "green" }),
				solverGroup([...blue.slice(0, 2), ...purple.slice(0, 2)], {
					confidence: 0.3,
				}),
				solverGroup([...blue.slice(2), ...purple.slice(2)], {
					confidence: 0.3,
				}),
			],
			{ complete: false },
		);
		const hardPartial = reconcile(candidate.groups, board, hesitant, {
			tier: "hard",
		});
		const easyPartial = reconcile(candidate.groups, board, hesitant, {
			tier: "easy",
		});
		expect(hardPartial.expectedMisses).toEqual([]);
		expect(easyPartial.expectedMisses).toEqual(["blue", "purple"]);
		const scoreFor = (reconciliation: typeof hardPartial) =>
			scoreCandidate({
				candidate,
				reconciliation,
				solver: hesitant,
				judge: null,
				config: baseConfig,
			});
		expect(scoreFor(easyPartial).dimensions.difficultyProgression).toBeLessThan(
			scoreFor(hardPartial).dimensions.difficultyProgression,
		);
		expect(scoreFor(hardPartial).hardRejects).toEqual([]);
		expect(scoreFor(easyPartial).hardRejects).toEqual([]);
	});
});

function bareOf(source: typeof candidate) {
	return { ...source, misdirections: [] };
}
