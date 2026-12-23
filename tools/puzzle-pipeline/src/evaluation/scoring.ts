import type { MisdirectionExpectations, ScoringConfig } from "../config.js";
import {
	type DimensionScores,
	type JudgeOutput,
	SCORE_DIMENSIONS,
	type ScoreDimension,
} from "../schema/judge.js";
import {
	type ArchitectOutput,
	DIFFICULTY_RANK,
	type Difficulty,
	GROUP_COUNT,
} from "../schema/puzzle.js";
import type { SolverOutput } from "../schema/solver.js";
import { normalizeEntry } from "../validation/normalize.js";
import type { ReconciliationResult } from "./reconcile.js";

export type HardRejectCode =
	| "alternative-complete-solution"
	| "invalid-category"
	| "invalid-expression"
	| "inconsistent-transformation";

export interface HardReject {
	code: HardRejectCode;
	detail: string;
}

export type ScoreSource = "heuristic" | "judge";

export interface EditorialScore {
	dimensions: DimensionScores;
	sources: Record<ScoreDimension, ScoreSource>;
	total: number;
	hardRejects: HardReject[];
	belowThreshold: string[];
	accepted: boolean;
}

export interface ScoringInput {
	candidate: ArchitectOutput;
	reconciliation: ReconciliationResult;
	solver: SolverOutput;
	judge: JudgeOutput | null;
	existingCategories: readonly string[];
	config: ScoringConfig;
}

/** Categories from the design brief's own examples; reusing them is penalized. */
const EXAMPLE_CATEGORY_MARKERS = [
	"de gato",
	"negro",
	"negra",
	"cuerpos celestes",
	"astros",
	"imperativos",
	"agregar a",
	"añadir a",
];

function clamp(value: number): number {
	return Math.max(0, Math.min(100, Math.round(value)));
}

function wordDifficultyLookup(
	candidate: ArchitectOutput,
): Map<string, Difficulty> {
	const map = new Map<string, Difficulty>();
	for (const group of candidate.groups) {
		for (const word of group.words) {
			map.set(normalizeEntry(word), group.difficulty);
		}
	}
	return map;
}

export function isAlternativeConfirmed(
	input: Pick<ScoringInput, "reconciliation" | "judge" | "config">,
): boolean {
	if (input.reconciliation.alternativeSolutions.length === 0) {
		return false;
	}
	if (input.judge) {
		return input.judge.alternativeSolutionConfirmed;
	}
	return input.config.hardReject.trustSolverFlagsWithoutJudge;
}

export function scoreSolutionUniqueness(
	input: Pick<ScoringInput, "reconciliation" | "judge" | "config">,
): number {
	const { reconciliation } = input;
	if (isAlternativeConfirmed(input)) {
		return 0;
	}
	const matched = reconciliation.matchedGroups.length;
	let base: number;
	if (matched === GROUP_COUNT) {
		base = 100;
	} else if (matched === 0) {
		base = 40;
	} else {
		base = 55 + 12 * matched;
	}
	if (reconciliation.alternativeSolutions.length > 0) {
		base = Math.min(base, 70);
	}
	return clamp(base);
}

export function scoreLinguisticValidity(
	reconciliation: ReconciliationResult,
): number {
	const invalid = reconciliation.linguisticFlags.filter(
		(flag) => flag.kind === "invalid-category",
	).length;
	const unnatural = reconciliation.linguisticFlags.filter(
		(flag) => flag.kind === "unnatural-expression",
	).length;
	return clamp(100 - 30 * invalid - 15 * unnatural);
}

export function scoreVocabularyAccessibility(
	reconciliation: ReconciliationResult,
): number {
	const obscure = reconciliation.linguisticFlags.filter(
		(flag) => flag.kind === "obscure-word",
	).length;
	return clamp(100 - 15 * obscure);
}

/** Share of the misdirection score each kind of decoy carries when the tier expects it. */
const MISDIRECTION_COMPONENT_WEIGHTS: Record<
	keyof MisdirectionExpectations,
	number
> = {
	nearMiss: 25,
	falseGroup: 20,
	ambiguous: 20,
	reinterpretation: 15,
	crossGroup: 20,
};

/**
 * Coverage of the decoys the tier asks for: each kind earns its share in
 * proportion to `min(count, expected) / expected`; kinds with an expectation
 * of zero are left out and the others share the whole score.
 */
export function scoreMisdirectionQuality(
	candidate: ArchitectOutput,
	expectations: MisdirectionExpectations,
): number {
	const lookup = wordDifficultyLookup(candidate);
	const count = (type: string): number =>
		candidate.misdirections.filter((entry) => entry.type === type).length;
	const counts: Record<keyof MisdirectionExpectations, number> = {
		nearMiss: count("near-miss"),
		falseGroup: count("false-group"),
		ambiguous: count("ambiguous"),
		reinterpretation: count("reinterpretation"),
		crossGroup: candidate.misdirections.filter((entry) => {
			if (entry.type === "ambiguous" || entry.type === "reinterpretation") {
				return false;
			}
			const difficulties = new Set(
				entry.words
					.map((word) => lookup.get(normalizeEntry(word)))
					.filter((value): value is Difficulty => value !== undefined),
			);
			return difficulties.size >= 2;
		}).length,
	};
	let earned = 0;
	let available = 0;
	for (const kind of Object.keys(
		MISDIRECTION_COMPONENT_WEIGHTS,
	) as (keyof MisdirectionExpectations)[]) {
		const expected = expectations[kind];
		if (expected <= 0) {
			continue;
		}
		const weight = MISDIRECTION_COMPONENT_WEIGHTS[kind];
		available += weight;
		earned += (weight * Math.min(counts[kind], expected)) / expected;
	}
	return available === 0 ? 100 : clamp((earned / available) * 100);
}

export function scoreCategoryOriginality(
	candidate: ArchitectOutput,
	existingCategories: readonly string[],
): number {
	const existing = new Set(existingCategories.map(normalizeEntry));
	let score = 100;
	for (const group of candidate.groups) {
		const category = normalizeEntry(group.category);
		if (existing.has(category)) {
			score -= 25;
		} else if (
			EXAMPLE_CATEGORY_MARKERS.some((marker) => category.includes(marker))
		) {
			score -= 25;
		}
	}
	const mechanics = new Set(
		candidate.groups.map((group) => normalizeEntry(group.mechanic)),
	);
	if (mechanics.size < 3) {
		score -= 15;
	}
	return clamp(score);
}

export function scoreDifficultyProgression(
	reconciliation: ReconciliationResult,
): number {
	let score = 100;
	const matched = new Set(
		reconciliation.matchedGroups.map((group) => group.difficulty),
	);
	if (reconciliation.matchedGroups.length === 0) {
		score -= 30;
	}
	if (matched.has("purple") && !matched.has("yellow")) {
		score -= 40;
	}
	if (!matched.has("yellow") && reconciliation.matchedGroups.length > 0) {
		score -= 15;
	}
	if (!matched.has("green") && reconciliation.matchedGroups.length > 0) {
		score -= 5;
	}
	// Groups the tier expected the solver to find (see `EXPECTED_SOLVED`).
	score -= 15 * reconciliation.expectedMisses.length;
	for (const group of reconciliation.matchedGroups) {
		const drift = Math.abs(
			DIFFICULTY_RANK[group.difficulty] -
				DIFFICULTY_RANK[group.estimatedDifficulty],
		);
		if (drift >= 2) {
			score -= 10;
		}
	}
	return clamp(score);
}

function collectHardRejects(input: ScoringInput): HardReject[] {
	const { reconciliation, judge, config } = input;
	const rejects: HardReject[] = [];
	const trustSolver = !judge && config.hardReject.trustSolverFlagsWithoutJudge;

	if (
		config.hardReject.alternativeCompleteSolution &&
		isAlternativeConfirmed(input)
	) {
		for (const alternative of reconciliation.alternativeSolutions) {
			rejects.push({
				code: "alternative-complete-solution",
				detail: `${alternative.explanation || "Alternative partition"}: ${alternative.groups
					.map((group) => `${group.category} [${group.words.join(", ")}]`)
					.join(" | ")}`,
			});
		}
	}
	if (config.hardReject.invalidCategory) {
		if (judge) {
			for (const invalid of judge.invalidCategories) {
				rejects.push({
					code: "invalid-category",
					detail: `${invalid.difficulty}: ${invalid.reason}`,
				});
			}
		} else if (trustSolver) {
			for (const flag of reconciliation.linguisticFlags) {
				if (flag.kind === "invalid-category") {
					rejects.push({
						code: "invalid-category",
						detail: `${flag.words.join(", ")}: ${flag.reason}`,
					});
				} else if (flag.kind === "unnatural-expression") {
					rejects.push({
						code: "invalid-expression",
						detail: `${flag.words.join(", ")}: ${flag.reason}`,
					});
				}
			}
		}
	}
	if (config.hardReject.inconsistentTransformation && judge) {
		for (const inconsistent of judge.inconsistentTransformations) {
			rejects.push({
				code: "inconsistent-transformation",
				detail: `${inconsistent.difficulty}: ${inconsistent.reason}`,
			});
		}
	}
	return rejects;
}

/**
 * Weighted editorial score. Heuristic dimensions come from the deterministic
 * reconciliation and the architect's declared misdirections; when the judge
 * ran, its scores replace the heuristics for every dimension except solution
 * uniqueness, which stays programmatic (the judge only confirms alternatives).
 */
export function scoreCandidate(input: ScoringInput): EditorialScore {
	const { candidate, reconciliation, judge, config } = input;
	const heuristic: DimensionScores = {
		linguisticValidity: scoreLinguisticValidity(reconciliation),
		solutionUniqueness: scoreSolutionUniqueness(input),
		misdirectionQuality: scoreMisdirectionQuality(
			candidate,
			config.misdirection,
		),
		categoryOriginality: scoreCategoryOriginality(
			candidate,
			input.existingCategories,
		),
		difficultyProgression: scoreDifficultyProgression(reconciliation),
		vocabularyAccessibility: scoreVocabularyAccessibility(reconciliation),
	};
	const dimensions: DimensionScores = { ...heuristic };
	const sources = Object.fromEntries(
		SCORE_DIMENSIONS.map((dimension) => [dimension, "heuristic"]),
	) as Record<ScoreDimension, ScoreSource>;
	if (judge) {
		for (const dimension of SCORE_DIMENSIONS) {
			if (dimension === "solutionUniqueness") {
				continue;
			}
			dimensions[dimension] = clamp(judge.scores[dimension]);
			sources[dimension] = "judge";
		}
	}

	const weightSum = SCORE_DIMENSIONS.reduce(
		(sum, dimension) => sum + config.weights[dimension],
		0,
	);
	const total =
		Math.round(
			(SCORE_DIMENSIONS.reduce(
				(sum, dimension) =>
					sum + config.weights[dimension] * dimensions[dimension],
				0,
			) /
				weightSum) *
				10,
		) / 10;

	const belowThreshold: string[] = [];
	if (total < config.acceptance.minTotal) {
		belowThreshold.push(
			`total ${total.toFixed(1)} < ${config.acceptance.minTotal}`,
		);
	}
	for (const dimension of SCORE_DIMENSIONS) {
		const minimum = config.acceptance.minPerDimension[dimension];
		if (minimum !== undefined && dimensions[dimension] < minimum) {
			belowThreshold.push(`${dimension} ${dimensions[dimension]} < ${minimum}`);
		}
	}
	const hardRejects = collectHardRejects(input);
	return {
		dimensions,
		sources,
		total,
		hardRejects,
		belowThreshold,
		accepted: hardRejects.length === 0 && belowThreshold.length === 0,
	};
}
