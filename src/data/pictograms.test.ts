import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import coverage from "./pictogram-coverage.json" with { type: "json" };
import {
	isPictogram,
	PICTOGRAM_COVERAGE,
	PICTOGRAM_FONT,
	pictogramIssue,
	stripVariationSelectors,
} from "./pictograms";

describe("pictogram coverage", () => {
	it("was built from the installed font version", () => {
		const installed = createRequire(import.meta.url)(
			`${PICTOGRAM_FONT.name}/package.json`,
		) as { version: string };
		expect(PICTOGRAM_FONT.version).toBe(installed.version);
	});

	it("expands the committed ranges to the recorded number of code points", () => {
		expect(PICTOGRAM_COVERAGE.size).toBe(coverage.codePoints);
		expect(PICTOGRAM_COVERAGE.has(0x1f992)).toBe(true); // 🦒
		expect(PICTOGRAM_COVERAGE.has(0x26f5)).toBe(true); // ⛵
		expect(PICTOGRAM_COVERAGE.has(0x1f7f1)).toBe(false); // reserved
	});
});

describe("pictogramIssue", () => {
	it("accepts one emoji code point, with or without a presentation selector", () => {
		for (const glyph of ["🦒", "🍎", "⛵", "☎", "☎️", "✈️", "🪸"])
			expect(pictogramIssue(glyph)).toBeNull();
		expect(stripVariationSelectors("☎️")).toBe("☎");
		expect(isPictogram("🦒")).toBe(true);
	});

	it("rejects more than one glyph", () => {
		expect(pictogramIssue("🍎🍌")).toContain("2 characters");
		expect(pictogramIssue("Pera")).toContain("4 characters");
		expect(pictogramIssue("🍎 ")).toContain("2 characters");
	});

	it("rejects emoji sequences: joiners, flags, keycaps and skin tones", () => {
		for (const glyph of ["🐦‍🔥", "🇲🇽", "1️⃣", "👍🏽", "👩‍🚀"])
			expect(pictogramIssue(glyph)).toContain("emoji sequence");
	});

	it("rejects characters that are not pictograms and glyphs the font lacks", () => {
		expect(pictogramIssue("A")).toContain("is not a pictogram");
		expect(pictogramIssue("3")).toContain("is not a pictogram");
		expect(pictogramIssue(String.fromCodePoint(0x1f7f1))).toContain(
			`is not in ${PICTOGRAM_FONT.name}`,
		);
	});
});
