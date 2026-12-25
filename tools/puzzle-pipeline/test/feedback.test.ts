import { describe, expect, it } from "vitest";
import { reconcile } from "../src/evaluation/reconcile.js";
import { scoreCandidate } from "../src/evaluation/scoring.js";
import { buildEditorialFeedback } from "../src/generation/feedback.js";
import {
	fixtureVariant,
	SAMPLE_JUDGE_OUTPUT_APPROVE,
} from "../src/provider/fixtures.js";
import type { JudgeOutput } from "../src/schema/judge.js";
import type { TileKind } from "../src/schema/puzzle.js";
import { createTempDirs, testConfig } from "./helpers.js";

const { scoring } = testConfig(await createTempDirs());

/** The last lines of the retry feedback on a puzzle that the blind solver solved whole. */
function instructions(
	judge: Partial<JudgeOutput> | null,
	tiles: TileKind = "text",
): string {
	const { candidate, solver } = fixtureVariant(0, tiles);
	const input = {
		candidate,
		solver,
		reconciliation: reconcile(candidate.groups, candidate.words, solver),
		judge: judge && { ...SAMPLE_JUDGE_OUTPUT_APPROVE, ...judge },
	};
	const feedback = buildEditorialFeedback({
		...input,
		score: scoreCandidate({ ...input, config: scoring }),
		minTotal: scoring.acceptance.minTotal,
		misdirection: scoring.misdirection,
	});
	return feedback.slice(feedback.indexOf("## Instructions"));
}

describe("which groups the retry keeps", () => {
	it("are the judge's, also when it would keep none", () => {
		expect(instructions({ keepGroups: ["green"] })).toMatch(
			/Keep these groups \(they worked\): "[^"]+" \(green\)\./,
		);
		const none = instructions({ keepGroups: [] });
		expect(none).toContain("No group is strong enough to keep as is.");
		for (const difficulty of ["yellow", "green", "blue", "purple"])
			expect(none).toMatch(
				new RegExp(`Rework or replace: .*\\(${difficulty}\\)`),
			);
	});

	it("are the ones that the solver found when no judge answered", () => {
		expect(instructions(null)).toMatch(
			/Keep these groups .*yellow.*green.*blue.*purple/,
		);
	});

	it.each<[TileKind, string, string]>([
		["text", "ACORDEÓN", "blue"],
		["pictogram", "🐭", "green"],
		["pictogram", "ratón", "green"],
		["pictogram", "🐭 ratón", "green"],
	])(
		"never have an entry that the players may not know (%s, %s)",
		(tiles, entry, difficulty) => {
			const text = instructions(
				{ unfamiliarEntries: [{ entry, reason: "Few know it." }] },
				tiles,
			);
			expect(text).toMatch(
				new RegExp(`Rework or replace: "[^"]+" \\(${difficulty}\\)\\.`),
			);
			expect(text).toMatch(/Keep these groups/);
		},
	);
});
