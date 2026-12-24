import { describe, expect, test } from "vitest";
import { measureEntry } from "./wordWidth";

describe("measureEntry", () => {
	test("adds up the word's capitals", () => {
		expect(measureEntry("abc")).toEqual({ ems: 2.24, tight: false });
	});

	test("accents take no width, and an unknown character takes a wide one", () => {
		expect(measureEntry("Ñéü")).toEqual(measureEntry("neu"));
		expect(measureEntry("7").ems).toBe(0.8);
	});

	test("an entry of several words is as wide as its widest", () => {
		expect(measureEntry("ab abcd ab").ems).toBe(measureEntry("abcd").ems);
	});

	test("a word is set tight from ten letters on", () => {
		expect(measureEntry("abcdefghij").tight).toBe(true);
		expect(measureEntry("abcdefghi abcd").tight).toBe(false);
	});
});
