import type { MisdirectionExpectations } from "../config.js";
import type { ReconciliationResult } from "../evaluation/reconcile.js";
import type { EditorialScore } from "../evaluation/scoring.js";
import { normalizeEntry } from "../game.js";
import type { ProviderOutputError } from "../provider/types.js";
import type { JudgeOutput } from "../schema/judge.js";
import {
	type ArchitectOutput,
	DIFFICULTIES,
	type Difficulty,
} from "../schema/puzzle.js";
import type { SolverOutput } from "../schema/solver.js";
import {
	formatIssues,
	type ValidationResult,
} from "../validation/structural.js";
import { describeMisdirectionMinimums } from "./architect.js";

const RESUBMIT =
	"Return the complete revised puzzle (all 16 entries, four groups, misdirections and validation), not a diff.";

export function buildStructuralFeedback(validation: ValidationResult): string {
	return [
		"Your previous puzzle failed deterministic validation and was rejected before any editorial review. Fix every problem below.",
		"",
		formatIssues(validation.issues),
		"",
		RESUBMIT,
	].join("\n");
}

export function buildOutputErrorFeedback(error: ProviderOutputError): string {
	const reason =
		error.kind === "max_tokens"
			? "it was cut off before completing the JSON; be more concise in explanations"
			: error.kind === "refusal"
				? "it was declined by a safety classifier; keep the content strictly about a family-friendly word game"
				: `it was not valid structured output (${error.kind})`;
	return `Your previous response could not be used: ${reason}. ${RESUBMIT}`;
}

export function buildEvaluationUnavailableFeedback(detail: string): string {
	return `Your previous puzzle could not be evaluated because of an infrastructure error (${detail}), not because of its content. Resubmit it, improving anything you can. ${RESUBMIT}`;
}

export interface EditorialFeedbackInput {
	candidate: ArchitectOutput;
	reconciliation: ReconciliationResult;
	solver: SolverOutput;
	judge: JudgeOutput | null;
	score: EditorialScore;
	minTotal: number;
	misdirection: MisdirectionExpectations;
}

function groupLabel(
	candidate: ArchitectOutput,
	difficulty: Difficulty,
): string {
	const group = candidate.groups.find(
		(entry) => entry.difficulty === difficulty,
	);
	return group ? `"${group.category}" (${difficulty})` : difficulty;
}

function formatGroups(
	groups: readonly { words: readonly string[]; category: string }[],
): string {
	return groups
		.map((group) => `  - ${group.category}: ${group.words.join(", ")}`)
		.join("\n");
}

/** Turns the editorial verdict into concrete revision instructions for the architect. */
export function buildEditorialFeedback(input: EditorialFeedbackInput): string {
	const { candidate, reconciliation, judge, score } = input;
	const lines: string[] = [
		"Your previous puzzle was rejected by the editorial pipeline. Revise it according to the findings below.",
		"",
		"## Blind solver (saw only the 16 words, nothing else)",
		`Outcome: ${reconciliation.status}; solver confidence ${reconciliation.solverConfidence.toFixed(2)}.`,
		`Matched intended groups: ${
			reconciliation.matchedGroups.length > 0
				? reconciliation.matchedGroups
						.map((group) => group.difficulty)
						.join(", ")
				: "none"
		}.`,
	];
	for (const warning of reconciliation.warnings) {
		lines.push(`- ${warning}`);
	}
	for (const missed of reconciliation.missedGroups) {
		const placements = missed.solverPlacement
			.map(
				(placement) =>
					`${placement.word} -> ${placement.solverCategory ?? "(unplaced)"}`,
			)
			.join("; ");
		lines.push(
			`- Missed ${groupLabel(candidate, missed.difficulty)}. The solver placed its words as: ${placements}.`,
		);
	}
	if (reconciliation.alternativeSolutions.length > 0) {
		const confirmed = judge ? judge.alternativeSolutionConfirmed : null;
		lines.push(
			"",
			`## Alternative complete solutions proposed by the solver${
				confirmed === null
					? ""
					: confirmed
						? " (CONFIRMED by the editorial judge)"
						: " (not confirmed by the editorial judge)"
			}`,
		);
		for (const alternative of reconciliation.alternativeSolutions) {
			lines.push(
				`- ${alternative.explanation || "No explanation given."}`,
				formatGroups(alternative.groups),
			);
		}
		lines.push(
			"Change at least one word in each alternative grouping so that this partition becomes impossible, without opening a new one.",
		);
	}
	if (reconciliation.linguisticFlags.length > 0) {
		lines.push("", "## Linguistic flags from the solver");
		for (const flag of reconciliation.linguisticFlags) {
			const where = flag.difficulty
				? ` in ${groupLabel(candidate, flag.difficulty)}`
				: "";
			lines.push(
				`- ${flag.kind}${where}: ${flag.words.join(", ")} — ${flag.reason}`,
			);
		}
	}
	const unfamiliar = judge?.unfamiliarEntries ?? [];
	if (unfamiliar.length > 0) {
		lines.push(
			"",
			"## Entries that the players may not know",
			...unfamiliar.map(({ entry, reason }) => `- ${entry}: ${reason}`),
			"Replace every one with something these children say or see every day. When a group has no such entry left, replace the whole group: a plain group is better than a hard word.",
		);
	}
	if (judge) {
		lines.push("", "## Editorial judge");
		for (const invalid of judge.invalidCategories) {
			lines.push(
				`- Invalid category ${groupLabel(candidate, invalid.difficulty)}: ${invalid.reason}`,
			);
		}
		for (const inconsistent of judge.inconsistentTransformations) {
			lines.push(
				`- Inconsistent transformation in ${groupLabel(candidate, inconsistent.difficulty)}: ${inconsistent.reason}`,
			);
		}
		if (judge.feedback.trim().length > 0) {
			lines.push(judge.feedback.trim());
		}
	}
	lines.push("", "## Editorial scores (0-100)");
	for (const [dimension, value] of Object.entries(score.dimensions)) {
		lines.push(`- ${dimension}: ${Math.round(value)}`);
	}
	lines.push(`Total: ${score.total.toFixed(1)} (minimum ${input.minTotal}).`);
	for (const hardReject of score.hardRejects) {
		lines.push(`- HARD REJECT [${hardReject.code}]: ${hardReject.detail}`);
	}
	for (const shortfall of score.belowThreshold) {
		lines.push(`- Below threshold: ${shortfall}`);
	}

	// An empty list is an answer too: the judge would keep none.
	const worked = judge
		? judge.keepGroups
		: reconciliation.matchedGroups
				.map((group) => group.difficulty)
				.filter(
					(difficulty) =>
						!reconciliation.linguisticFlags.some(
							(flag) => flag.difficulty === difficulty,
						),
				);
	const unknown = new Set(unfamiliar.map(({ entry }) => normalizeEntry(entry)));
	const labels = new Map(
		candidate.labels?.map(({ glyph, label }) => [glyph, label]),
	);
	const keep = worked.filter(
		(difficulty) =>
			!candidate.groups.some(
				(group) =>
					group.difficulty === difficulty &&
					group.words.some((word) => {
						const label = labels.get(word) ?? word;
						return [word, label, `${word} ${label}`].some((name) =>
							unknown.has(normalizeEntry(name)),
						);
					}),
			),
	);
	const replace = DIFFICULTIES.filter(
		(difficulty) => !keep.includes(difficulty),
	);
	lines.push(
		"",
		"## Instructions",
		keep.length > 0
			? `Keep these groups (they worked): ${keep.map((difficulty) => groupLabel(candidate, difficulty)).join(", ")}.`
			: "No group is strong enough to keep as is.",
		replace.length > 0
			? `Rework or replace: ${replace.map((difficulty) => groupLabel(candidate, difficulty)).join(", ")}.`
			: "Adjust individual words rather than whole groups.",
		`Keep the decoy minimums for this tier (${describeMisdirectionMinimums(input.misdirection)}) and re-run your adversarial self-check for alternative complete solutions.`,
		RESUBMIT,
	);
	return lines.join("\n");
}
