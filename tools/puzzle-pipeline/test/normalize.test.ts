import { describe, expect, it } from "vitest";
import {
	accentInsensitiveKey,
	findDuplicates,
	normalizeEntry,
	sameEntry,
} from "../src/validation/normalize.js";

describe("normalizeEntry", () => {
	it("treats NFC and NFD spellings of the same word as equal", () => {
		const nfc = "árbol".normalize("NFC");
		const nfd = "árbol".normalize("NFD");
		expect(nfc).not.toBe(nfd);
		expect(normalizeEntry(nfc)).toBe(normalizeEntry(nfd));
	});

	it("ignores case and surrounding or repeated whitespace", () => {
		expect(normalizeEntry("  Media   Luna ")).toBe("media luna");
		expect(sameEntry("LIMÓN", "limón")).toBe(true);
	});

	it("keeps accent distinctions such as SI/SÍ and EL/ÉL", () => {
		expect(normalizeEntry("SI")).not.toBe(normalizeEntry("SÍ"));
		expect(normalizeEntry("EL")).not.toBe(normalizeEntry("ÉL"));
		expect(normalizeEntry("papa")).not.toBe(normalizeEntry("papá"));
	});

	it("offers a separate accent-insensitive key for warnings", () => {
		expect(accentInsensitiveKey("SÍ")).toBe(accentInsensitiveKey("si"));
		expect(accentInsensitiveKey("ÉL")).toBe("el");
	});
});

describe("findDuplicates", () => {
	it("groups entries that normalize to the same key", () => {
		const duplicates = findDuplicates(["Lima", "lima ", "Toronja", "LIMA"]);
		expect(duplicates).toHaveLength(1);
		expect(duplicates[0]?.entries).toEqual(["Lima", "lima ", "LIMA"]);
	});

	it("returns nothing for distinct entries", () => {
		expect(findDuplicates(["sí", "si", "el", "él"])).toEqual([]);
	});
});
