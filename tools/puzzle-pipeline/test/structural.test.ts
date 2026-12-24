import { describe, expect, it } from "vitest";
import { SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT } from "../src/provider/fixtures.js";
import type { ArchitectOutput } from "../src/schema/puzzle.js";
import { canonicalizeCandidate } from "../src/validation/canonicalize.js";
import { validateStructure } from "../src/validation/structural.js";
import { cloneCandidate, groupAt, pick } from "./helpers.js";

/** Validates a candidate the way the pipeline does, cleaned up first. */
function codes(candidate: ArchitectOutput) {
	const result = validateStructure(canonicalizeCandidate(candidate));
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

	it("rejects words that differ only by accents, as the game does", () => {
		const candidate = cloneCandidate();
		// Tambor and Baloncesto are not referenced by any misdirection, so only the accent pair changes.
		groupAt(candidate, 0).words[2] = "Papa";
		groupAt(candidate, 1).words[2] = "Papá";
		candidate.words = candidate.groups.flatMap((group) => group.words);
		const { result, issueCodes } = codes(candidate);
		expect(issueCodes).toEqual(["accent-variant"]);
		expect(result.issues[0]?.message).toContain("Papa, Papá");
	});

	it("reports everything at once, whatever else is wrong", () => {
		const candidate = cloneCandidate();
		groupAt(candidate, 0).explanation = " ";
		groupAt(candidate, 3).mechanic = "";
		pick(candidate.misdirections, 1).explanation = "";
		const texts = [
			"the yellow group's explanation: ",
			"the purple group's mechanic: ",
			"misdirections.1.explanation: ",
		];
		const reported = (broken: ArchitectOutput) => {
			const { issues } = codes(broken).result;
			for (const text of texts)
				expect(
					issues.filter(({ message }) => message.startsWith(text)),
				).toHaveLength(1);
			return issues
				.map(({ code }) => code)
				.filter((code) => code !== "game-rule");
		};
		expect(reported(candidate)).toEqual([]);

		const repeated = structuredClone(candidate);
		groupAt(repeated, 1).words[0] = pick(groupAt(repeated, 0).words, 0);
		expect(reported(repeated)).toContain("word-in-multiple-groups");

		const five = structuredClone(candidate);
		five.groups.push({ ...groupAt(five, 1), category: "Otra" });
		expect(reported(five)).toContain("group-count");

		const three = structuredClone(candidate);
		three.groups.splice(1, 1);
		expect(reported(three)).toContain("group-count");
	});

	it("says each thing once", () => {
		const candidate = cloneCandidate();
		groupAt(candidate, 1).category = groupAt(
			candidate,
			0,
		).category.toUpperCase();
		pick(candidate.misdirections, 0).words.push("Trompeta");
		candidate.groups.reverse();
		expect(codes(candidate).issueCodes).toEqual([
			"category-repeated",
			"misdirection-unknown-word",
		]);
	});

	it("spells the board and the decoys as the groups do", () => {
		const candidate = cloneCandidate();
		const [decoy] = candidate.misdirections;
		const word = decoy?.words[0] ?? "";
		candidate.words = candidate.words.map((entry) => entry.toUpperCase());
		if (decoy) decoy.words[0] = ` ${word.toUpperCase()}`;
		const clean = canonicalizeCandidate(candidate);
		expect(clean.words).toEqual(cloneCandidate().words);
		expect(clean.misdirections[0]?.words[0]).toBe(word);
		expect(codes(candidate).result.ok).toBe(true);
	});
});

describe("validateStructure with pictogram tiles", () => {
	const clonePictogram = (): ArchitectOutput =>
		structuredClone(SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT);
	/** The fixture with one glyph swapped everywhere it appears. */
	function swapGlyph(from: string, to: string): ArchitectOutput {
		const candidate = clonePictogram();
		const swap = (word: string) => (word === from ? to : word);
		candidate.words = candidate.words.map(swap);
		for (const group of candidate.groups) group.words = group.words.map(swap);
		for (const misdirection of candidate.misdirections)
			misdirection.words = misdirection.words.map(swap);
		candidate.labels = candidate.labels?.map((label) => ({
			...label,
			glyph: swap(label.glyph),
		}));
		return candidate;
	}
	const validate = (candidate: ArchitectOutput) =>
		validateStructure(canonicalizeCandidate(candidate, "pictogram"), {
			tiles: "pictogram",
		});
	const codesOf = (candidate: ArchitectOutput) =>
		validate(candidate).issues.map((issue) => issue.code);

	it("accepts the pictogram fixture", () => {
		const result = validate(clonePictogram());
		expect(result.ok).toBe(true);
		expect(result.issues).toEqual([]);
	});

	it("rejects a sequence, a word and a glyph outside the font", () => {
		expect(codesOf(swapGlyph("🍎", "🐦‍🔥"))).toEqual(["pictogram-invalid"]);
		expect(codesOf(swapGlyph("🍎", "Manzana"))).toEqual(["pictogram-invalid"]);
		const outside = validate(swapGlyph("🍎", String.fromCodePoint(0x1f7f1)));
		expect(outside.issues.map((issue) => issue.code)).toEqual([
			"pictogram-invalid",
		]);
		expect(outside.issues[0]?.message).toContain("is not in");
	});

	it("treats a glyph with and without its presentation selector as one entry", () => {
		const candidate = swapGlyph("🍎", "☎️");
		candidate.words = candidate.words.map((word) =>
			word === "☎️" ? "☎" : word,
		);
		expect(validate(candidate).ok).toBe(true);
	});

	it("requires one non-empty, unique label per glyph and no stray labels", () => {
		const missing = clonePictogram();
		missing.labels = missing.labels?.filter((label) => label.glyph !== "🍌");
		expect(codesOf(missing)).toEqual(["label-missing"]);

		const stray = clonePictogram();
		stray.labels?.push({ glyph: "🦒", label: "jirafa" });
		expect(codesOf(stray)).toEqual(["label-unknown-glyph"]);

		const twice = clonePictogram();
		twice.labels?.push({ glyph: "🍌", label: "banana" });
		expect(codesOf(twice)).toEqual(["label-repeated"]);

		const sameName = clonePictogram();
		const grapes = sameName.labels?.find((label) => label.glyph === "🍇");
		if (grapes) grapes.label = "Manzana";
		expect(codesOf(sameName)).toEqual(["label-repeated"]);

		const empty = clonePictogram();
		const pear = empty.labels?.find((label) => label.glyph === "🍓");
		if (pear) pear.label = " ";
		expect(codesOf(empty)).toEqual(["label-empty"]);

		const none = clonePictogram();
		none.labels = undefined;
		expect(new Set(codesOf(none))).toEqual(new Set(["label-missing"]));
		expect(codesOf(none)).toHaveLength(16);
	});

	it("rejects a pictogram on a text board", () => {
		const candidate = cloneCandidate();
		// Tambor is referenced by no misdirection, so only the tile rule trips.
		candidate.words = candidate.words.map((word) =>
			word === "Tambor" ? "🎸" : word,
		);
		groupAt(candidate, 0).words[2] = "🎸";
		expect(
			validateStructure(candidate, { tiles: "text" }).issues.map(
				(issue) => issue.code,
			),
		).toEqual(["pictogram-in-text"]);
		// Without `tiles`, a text run: the same rule applies.
		expect(validateStructure(candidate).ok).toBe(false);
	});
});
