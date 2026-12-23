import { describe, expect, it } from "vitest";
import { validateStructure } from "../src/validation/structural.js";
import { cloneCandidate, groupAt } from "./helpers.js";

function codes(
	candidate: ReturnType<typeof cloneCandidate>,
	accentVariants?: "reject" | "warn",
) {
	const result = validateStructure(
		candidate,
		accentVariants ? { accentVariants } : {},
	);
	return { result, issueCodes: result.issues.map((issue) => issue.code) };
}

describe("validateStructure", () => {
	it("accepts the fixture puzzle", () => {
		const { result } = codes(cloneCandidate());
		expect(result.ok).toBe(true);
		expect(result.issues).toEqual([]);
	});

	it("rejects duplicate words that differ only by case or whitespace", () => {
		const candidate = cloneCandidate();
		groupAt(candidate, 1).words[0] = " GUITARRA ";
		const { result, issueCodes } = codes(candidate);
		expect(result.ok).toBe(false);
		expect(issueCodes).toContain("word-in-multiple-groups");
	});

	it("rejects duplicates hidden behind Unicode decomposition", () => {
		const candidate = cloneCandidate();
		groupAt(candidate, 0).words[3] = "Violín".normalize("NFD");
		groupAt(candidate, 1).words[0] = "Violín".normalize("NFC");
		candidate.words = candidate.groups.flatMap((group) => group.words);
		const { issueCodes } = codes(candidate);
		expect(issueCodes).toContain("word-in-multiple-groups");
	});

	it("reports a repeated word inside one group as duplicate-word", () => {
		const candidate = cloneCandidate();
		groupAt(candidate, 0).words[1] = "Guitarra";
		const { issueCodes } = codes(candidate);
		expect(issueCodes).toContain("duplicate-word");
	});

	it("rejects a group with the wrong number of members", () => {
		const candidate = cloneCandidate();
		const purple = groupAt(candidate, 3);
		purple.words = purple.words.slice(0, 3);
		const { issueCodes } = codes(candidate);
		expect(issueCodes).toContain("group-size");
		expect(issueCodes).toContain("word-count");
	});

	it("rejects five groups and repeated or missing difficulties", () => {
		const candidate = cloneCandidate();
		candidate.groups.push({
			...groupAt(candidate, 0),
			difficulty: "purple",
			category: "Otra",
		});
		const { issueCodes } = codes(candidate);
		expect(issueCodes).toContain("group-count");
		expect(issueCodes).toContain("difficulty-repeated");

		const missing = cloneCandidate();
		groupAt(missing, 2).difficulty = "green";
		const result = codes(missing);
		expect(result.issueCodes).toContain("difficulty-missing");
		expect(result.issueCodes).toContain("difficulty-repeated");
	});

	it("requires the board to be a permutation of the group words", () => {
		const candidate = cloneCandidate();
		candidate.words[0] = "Trompeta";
		const { issueCodes } = codes(candidate);
		expect(issueCodes).toContain("board-missing-word");
		expect(issueCodes).toContain("board-extra-word");
	});

	it("rejects misdirections that mention words outside the puzzle", () => {
		const candidate = cloneCandidate();
		candidate.misdirections[0]?.words.push("Trompeta");
		const { issueCodes } = codes(candidate);
		expect(issueCodes).toContain("misdirection-unknown-word");
	});

	it("rejects repeated category names", () => {
		const candidate = cloneCandidate();
		groupAt(candidate, 1).category = groupAt(
			candidate,
			0,
		).category.toUpperCase();
		const { issueCodes } = codes(candidate);
		expect(issueCodes).toContain("category-repeated");
	});

	it("treats accent-only variants per policy: rejected by default, warned when configured", () => {
		const candidate = cloneCandidate();
		// Tambor and Baloncesto are not referenced by any misdirection, so only the accent pair changes.
		groupAt(candidate, 0).words[2] = "Papa";
		groupAt(candidate, 1).words[2] = "Papá";
		candidate.words = candidate.groups.flatMap((group) => group.words);
		const rejected = codes(candidate, "reject");
		expect(rejected.result.ok).toBe(false);
		expect(rejected.issueCodes).toContain("accent-variant");

		const warned = codes(candidate, "warn");
		expect(warned.result.ok).toBe(true);
		expect(warned.result.warnings.map((warning) => warning.code)).toContain(
			"accent-variant",
		);
	});
});
