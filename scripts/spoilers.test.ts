import { describe, expect, it } from "vitest";
import { pictogramPuzzle, testPuzzle } from "../src/game/fixtures";
import { spoilerFilter } from "./spoilers";

const [yellow, , , purple] = testPuzzle.groups;
const redact = spoilerFilter([testPuzzle, pictogramPuzzle]);
const word = yellow.words[1];
const place = `‹#${testPuzzle.id} yellow word 2›`;

describe("spoilerFilter", () => {
	it("says where a word is instead of the word, in any case", () => {
		expect(redact(`getByRole('button', { name: '${word}' })`)).toBe(
			`getByRole('button', { name: '${place}' })`,
		);
		expect(redact(`>${word.toUpperCase()}</button>`)).toBe(
			`>${place}</button>`,
		);
		expect(redact(`"1\\n${word}\\n2"`)).toBe(`"1\\n${place}\\n2"`);
	});

	it("leaves longer words that contain one alone", () => {
		expect(redact(`x${word} ${word}x`)).toBe(`x${word} ${word}x`);
	});

	it("hides sentences whole, cut short, or escaped", () => {
		const group = {
			...purple,
			category: "___ de (casa)",
			explanation: `Una explicación "larga" que sigue y sigue hasta el final.`,
		};
		const [a, b, c] = testPuzzle.groups;
		const hide = spoilerFilter([{ ...testPuzzle, groups: [a, b, c, group] }]);
		const at = `‹#${testPuzzle.id} purple`;
		expect(hide(`<p>${group.explanation}</p>`)).toBe(
			`<p>${at} explanation›</p>`,
		);
		expect(hide(JSON.stringify(group.explanation))).toBe(
			`"${at} explanation›"`,
		);
		expect(hide(`<p>${group.explanation.slice(0, 40)}…</p>`)).toBe(
			`<p>${at} explanation›</p>`,
		);
		expect(hide("/^___ de \\(casa\\)$/")).toBe(`/^${at} category›$/`);
	});

	it("hides glyphs and their names", () => {
		const [group] = pictogramPuzzle.groups;
		const glyph = group.words[0];
		const hide = spoilerFilter([pictogramPuzzle]);
		expect(hide(`${glyph} ${pictogramPuzzle.labels[glyph]}`)).toBe(
			`‹#${pictogramPuzzle.id} yellow word 1› ‹#${pictogramPuzzle.id} yellow label 1›`,
		);
	});

	it("lets nothing of a puzzle through", () => {
		for (const puzzle of [testPuzzle, pictogramPuzzle])
			for (const { words, category, clue, explanation } of puzzle.groups)
				for (const text of [...words, category, clue, explanation])
					expect(redact(text)).toMatch(/^‹[^›]+›$/);
	});
});
