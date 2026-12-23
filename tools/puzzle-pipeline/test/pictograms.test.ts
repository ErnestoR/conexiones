import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, PACKAGE_DIR } from "../src/config.js";
import {
	containsPictogram,
	loadPictogramCoverage,
	pictogramIssue,
	stripVariationSelectors,
} from "../src/validation/pictograms.js";

const COVERAGE_PATH = path.resolve(
	PACKAGE_DIR,
	"../../src/data/pictogram-coverage.json",
);
const coverage = loadPictogramCoverage(COVERAGE_PATH);

describe("loadPictogramCoverage", () => {
	it("reads the app's committed font coverage, which config.json points at", () => {
		expect(loadConfig().pictogramCoveragePath).toBe(COVERAGE_PATH);
		expect(coverage.font).toBe("@fontsource-variable/noto-emoji");
		expect(coverage.codePoints.size).toBeGreaterThan(1000);
		expect(coverage.codePoints.has(0x1f992)).toBe(true);
		expect(coverage.codePoints.has(0x1f7f1)).toBe(false);
	});
});

describe("pictogramIssue", () => {
	it("accepts one emoji code point, with or without a presentation selector", () => {
		for (const glyph of ["🦒", "🍎", "⛵", "☎", "☎️", "✈️"]) {
			expect(pictogramIssue(glyph, coverage)).toBeNull();
		}
		expect(stripVariationSelectors("☎️")).toBe("☎");
	});

	it("rejects words, several glyphs, sequences, plain characters and glyphs the font lacks", () => {
		expect(pictogramIssue("Pera", coverage)).toContain("4 characters");
		expect(pictogramIssue("🍎🍌", coverage)).toContain("2 characters");
		for (const glyph of ["🐦‍🔥", "🇲🇽", "1️⃣", "👍🏽"]) {
			expect(pictogramIssue(glyph, coverage)).toContain("emoji sequence");
		}
		expect(pictogramIssue("A", coverage)).toContain("not a pictogram");
		expect(pictogramIssue(String.fromCodePoint(0x1f7f1), coverage)).toContain(
			"is not in @fontsource-variable/noto-emoji",
		);
	});
});

describe("containsPictogram", () => {
	it("spots a glyph inside a text entry", () => {
		expect(containsPictogram("🍐")).toBe(true);
		expect(containsPictogram("Pera 🍐")).toBe(true);
		expect(containsPictogram("Pera")).toBe(false);
		expect(containsPictogram("Ñandú")).toBe(false);
	});
});
