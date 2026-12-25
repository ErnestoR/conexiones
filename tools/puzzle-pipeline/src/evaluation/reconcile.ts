import { normalizeEntry } from "../game.js";
import {
	BOARD_SIZE,
	type Difficulty,
	type DifficultyTier,
	GROUP_COUNT,
	GROUP_SIZE,
	type Group,
} from "../schema/puzzle.js";
import type { SolverOutput } from "../schema/solver.js";

export type ReconciliationStatus =
	| "exact"
	| "partial"
	| "unsolved"
	| "alternative-complete-solution"
	| "linguistically-invalid";

export interface MatchedGroup {
	difficulty: Difficulty;
	category: string;
	solverCategory: string;
	solverConfidence: number;
	estimatedDifficulty: Difficulty;
}

export interface MissedGroup {
	difficulty: Difficulty;
	category: string;
	words: string[];
	solverPlacement: { word: string; solverCategory: string | null }[];
}

export interface AlternativeSolution {
	source: "solver-solution" | "solver-alternative";
	groups: { words: string[]; category: string }[];
	explanation: string;
	partitionKey: string;
}

export type LinguisticFlagKind =
	"invalid-category" | "unnatural-expression" | "obscure-word";

export interface LinguisticFlag {
	kind: LinguisticFlagKind;
	difficulty: Difficulty | null;
	words: string[];
	reason: string;
}

export interface ReconciliationResult {
	status: ReconciliationStatus;
	matchedGroups: MatchedGroup[];
	missedGroups: MissedGroup[];
	solverSolutionComplete: boolean;
	solverSolutionIsIntended: boolean;
	alternativeSolutions: AlternativeSolution[];
	/** Alternatives the solver proposed that were not valid partitions (or repeated the intended one). */
	discardedAlternatives: number;
	linguisticFlags: LinguisticFlag[];
	solverConfidence: number;
	/** Groups the tier expects the blind solver to find (`EXPECTED_SOLVED`) that it missed. */
	expectedMisses: Difficulty[];
	/** One line per expected miss: surfaced to the log, the judge and the architect's feedback. Whether it rejects is up to `scoring.hardReject.expectedMiss`. */
	warnings: string[];
}

/**
 * Which intended groups the blind solver is expected to find at each tier.
 * Missing one is a warning and a difficulty-progression penalty. On an ordinary
 * puzzle it is never a reject; on a kids puzzle it always is
 * (`scoring.hardReject.expectedMiss`). An unsolved purple on a hard puzzle is
 * by design.
 */
export const EXPECTED_SOLVED: Record<DifficultyTier, readonly Difficulty[]> = {
	easy: ["yellow", "green", "blue", "purple"],
	medium: ["yellow", "green", "blue"],
	hard: ["yellow"],
};

export interface ReconcileOptions {
	tier: DifficultyTier;
}

const GROUP_SEPARATOR = "\u001f";
const PARTITION_SEPARATOR = "\u001e";

/**
 * The solver must stand behind every non-intended group in its own solution
 * (and mark it complete) before that solution counts as an alternative;
 * low-confidence leftovers are an unsolved board, not a second answer.
 */
export const MIN_ALTERNATIVE_GROUP_CONFIDENCE = 0.5;

/** Order-independent identity of a group of words. */
export function canonicalGroupKey(words: readonly string[]): string {
	return words.map(normalizeEntry).sort().join(GROUP_SEPARATOR);
}

/** Order-independent identity of a whole partition. */
export function canonicalPartitionKey(
	groups: readonly (readonly string[])[],
): string {
	return groups.map(canonicalGroupKey).sort().join(PARTITION_SEPARATOR);
}

/** Four disjoint groups of four that together cover the board exactly once. */
export function isValidPartition(
	groups: readonly (readonly string[])[],
	board: readonly string[],
): boolean {
	if (groups.length !== GROUP_COUNT) {
		return false;
	}
	const boardKeys = new Set(board.map(normalizeEntry));
	if (boardKeys.size !== BOARD_SIZE) {
		return false;
	}
	const seen = new Set<string>();
	for (const group of groups) {
		if (group.length !== GROUP_SIZE) {
			return false;
		}
		for (const word of group) {
			const key = normalizeEntry(word);
			if (!boardKeys.has(key) || seen.has(key)) {
				return false;
			}
			seen.add(key);
		}
	}
	return seen.size === BOARD_SIZE;
}

function difficultyOfWord(intended: readonly Group[]): Map<string, Difficulty> {
	const map = new Map<string, Difficulty>();
	for (const group of intended) {
		for (const word of group.words) {
			map.set(normalizeEntry(word), group.difficulty);
		}
	}
	return map;
}

function dominantDifficulty(
	words: readonly string[],
	lookup: ReadonlyMap<string, Difficulty>,
): Difficulty | null {
	const counts = new Map<Difficulty, number>();
	for (const word of words) {
		const difficulty = lookup.get(normalizeEntry(word));
		if (difficulty) {
			counts.set(difficulty, (counts.get(difficulty) ?? 0) + 1);
		}
	}
	let best: Difficulty | null = null;
	let bestCount = 0;
	for (const [difficulty, count] of counts) {
		if (count > bestCount) {
			best = difficulty;
			bestCount = count;
		}
	}
	return best;
}

/**
 * Compares the blind solver's report with the intended solution. Group order
 * and word order never matter; words are compared after normalization so the
 * solver's uppercase copies match the architect's natural-case entries.
 */
export function reconcile(
	intended: readonly Group[],
	board: readonly string[],
	solver: SolverOutput,
	options: ReconcileOptions = { tier: "hard" },
): ReconciliationResult {
	const intendedByKey = new Map(
		intended.map((group) => [canonicalGroupKey(group.words), group]),
	);
	const intendedPartitionKey = canonicalPartitionKey(
		intended.map((group) => group.words),
	);
	const wordDifficulty = difficultyOfWord(intended);

	const matchedGroups: MatchedGroup[] = [];
	const matchedDifficulties = new Set<Difficulty>();
	for (const solverGroup of solver.solution) {
		const match = intendedByKey.get(canonicalGroupKey(solverGroup.words));
		if (match && !matchedDifficulties.has(match.difficulty)) {
			matchedDifficulties.add(match.difficulty);
			matchedGroups.push({
				difficulty: match.difficulty,
				category: match.category,
				solverCategory: solverGroup.category,
				solverConfidence: solverGroup.confidence,
				estimatedDifficulty: solverGroup.estimatedDifficulty,
			});
		}
	}

	const solverCategoryOfWord = new Map<string, string>();
	for (const solverGroup of solver.solution) {
		for (const word of solverGroup.words) {
			solverCategoryOfWord.set(normalizeEntry(word), solverGroup.category);
		}
	}
	const missedGroups: MissedGroup[] = intended
		.filter((group) => !matchedDifficulties.has(group.difficulty))
		.map((group) => ({
			difficulty: group.difficulty,
			category: group.category,
			words: [...group.words],
			solverPlacement: group.words.map((word) => ({
				word,
				solverCategory: solverCategoryOfWord.get(normalizeEntry(word)) ?? null,
			})),
		}));

	const solverGroups = solver.solution.map((group) => group.words);
	const solverSolutionComplete = isValidPartition(solverGroups, board);
	const solverSolutionIsIntended =
		solverSolutionComplete &&
		canonicalPartitionKey(solverGroups) === intendedPartitionKey;

	const alternativeSolutions: AlternativeSolution[] = [];
	const seenPartitions = new Set<string>([intendedPartitionKey]);
	let discardedAlternatives = 0;
	const consider = (
		source: AlternativeSolution["source"],
		groups: readonly { words: string[]; category: string }[],
		explanation: string,
	): void => {
		const words = groups.map((group) => group.words);
		if (!isValidPartition(words, board)) {
			discardedAlternatives += 1;
			return;
		}
		const partitionKey = canonicalPartitionKey(words);
		if (seenPartitions.has(partitionKey)) {
			discardedAlternatives += 1;
			return;
		}
		seenPartitions.add(partitionKey);
		alternativeSolutions.push({
			source,
			groups: groups.map((group) => ({
				words: [...group.words],
				category: group.category,
			})),
			explanation,
			partitionKey,
		});
	};
	const solverCommitted =
		solver.complete &&
		solver.solution.every(
			(group) =>
				intendedByKey.has(canonicalGroupKey(group.words)) ||
				group.confidence >= MIN_ALTERNATIVE_GROUP_CONFIDENCE,
		);
	if (solverSolutionComplete && !solverSolutionIsIntended && solverCommitted) {
		consider(
			"solver-solution",
			solver.solution.map((group) => ({
				words: group.words,
				category: group.category,
			})),
			"The solver's own complete solution differs from the intended one.",
		);
	}
	for (const alternative of solver.alternativeCompleteSolutions) {
		consider("solver-alternative", alternative.groups, alternative.explanation);
	}

	const linguisticFlags: LinguisticFlag[] = [];
	for (const invalid of solver.invalidCategories) {
		const match = intendedByKey.get(canonicalGroupKey(invalid.words));
		linguisticFlags.push({
			kind: "invalid-category",
			difficulty: match
				? match.difficulty
				: dominantDifficulty(invalid.words, wordDifficulty),
			words: [...invalid.words],
			reason: `${invalid.category}: ${invalid.reason}`,
		});
	}
	for (const unnatural of solver.unnaturalExpressions) {
		linguisticFlags.push({
			kind: "unnatural-expression",
			difficulty: dominantDifficulty(unnatural.words, wordDifficulty),
			words: [...unnatural.words],
			reason: unnatural.reason,
		});
	}
	for (const obscure of solver.obscureWords) {
		linguisticFlags.push({
			kind: "obscure-word",
			difficulty: wordDifficulty.get(normalizeEntry(obscure.word)) ?? null,
			words: [obscure.word],
			reason: obscure.reason,
		});
	}

	let status: ReconciliationStatus;
	if (alternativeSolutions.length > 0) {
		status = "alternative-complete-solution";
	} else if (linguisticFlags.some((flag) => flag.kind !== "obscure-word")) {
		status = "linguistically-invalid";
	} else if (matchedGroups.length === GROUP_COUNT) {
		status = "exact";
	} else if (matchedGroups.length === 0) {
		status = "unsolved";
	} else {
		status = "partial";
	}

	const expectedMisses = EXPECTED_SOLVED[options.tier].filter(
		(difficulty) => !matchedDifficulties.has(difficulty),
	);
	const warnings = expectedMisses.map((difficulty) => {
		const group = intended.find((entry) => entry.difficulty === difficulty);
		return `Tier ${options.tier}: the blind solver did not find the ${difficulty} group${
			group ? ` "${group.category}"` : ""
		}; a ${options.tier} puzzle should let a careful player find ${EXPECTED_SOLVED[
			options.tier
		].join(", ")}.`;
	});

	return {
		status,
		matchedGroups,
		missedGroups,
		solverSolutionComplete,
		solverSolutionIsIntended,
		alternativeSolutions,
		discardedAlternatives,
		linguisticFlags,
		solverConfidence: solver.overallConfidence,
		expectedMisses,
		warnings,
	};
}
