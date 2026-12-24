import { describe, expect, it } from "vitest";
import {
	SAMPLE_ARCHITECT_OUTPUT,
	SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT,
} from "../src/provider/fixtures.js";
import type {
	ArchitectOutput,
	Puzzle,
	TileKind,
} from "../src/schema/puzzle.js";
import { categoryKey } from "../src/validation/normalize.js";
import { repeatIssues, usedContent } from "../src/validation/repeats.js";
import { validateStructure } from "../src/validation/structural.js";
import { groupAt } from "./helpers.js";

/** The day of the puzzle being made, and of the earlier ones unless a test says otherwise. */
const DAY = "2027-01-15";

/** An earlier puzzle: only its groups, labels and day matter here. */
function earlier(
	id: number,
	groups: Record<string, string[]>,
	labels?: Record<string, string>,
	date: string | undefined = DAY,
): Puzzle {
	return {
		...SAMPLE_ARCHITECT_OUTPUT,
		id,
		date,
		difficulty: "medium",
		tiles: labels ? "pictogram" : "text",
		labels,
		groups: Object.entries(groups).map(([category, words]) => ({
			...groupAt(SAMPLE_ARCHITECT_OUTPUT, 0),
			category,
			words,
		})),
	};
}

function check(
	puzzles: Puzzle[],
	candidate: ArchitectOutput = SAMPLE_ARCHITECT_OUTPUT,
	{ max = 2, tiles = "text" as TileKind } = {},
) {
	return repeatIssues(candidate, usedContent(puzzles, tiles, DAY), max);
}

describe("categoryKey", () => {
	it("ignores case, accents, punctuation, blanks and spacing, and nothing else", () => {
		expect(categoryKey("  ROMPER  él ___ ")).toBe(categoryKey("Romper el…"));
		expect(categoryKey("___ marino/a")).toBe("marino a");
		expect(categoryKey("Ponte ___ (¡mantente alerta!)")).toBe(
			"ponte mantente alerta",
		);
		expect(categoryKey("Dar ___")).not.toBe(categoryKey("Dar la ___"));
	});
});

describe("repeatIssues", () => {
	it("rejects a category of an earlier puzzle however it is written, and names both", () => {
		expect(check([earlier(7, { "¡ROMPER él...!": ["a"] })])).toEqual([
			{
				code: "category-reused",
				difficulty: "purple",
				message:
					'Category "Romper el ___" (purple) was already used in puzzle #7 as "¡ROMPER él...!". Build this group on a different idea.',
			},
		]);
		expect(check([earlier(7, { "Romper la ___": ["a"] })])).toEqual([]);
	});

	it("allows two reused words and rejects a third, naming all of them and their puzzles", () => {
		const two = [
			earlier(3, { Uno: ["PIANO", "mesa"] }),
			earlier(5, { Dos: ["Molde", "piano"] }),
		];
		expect(check(two)).toEqual([]);
		// «Record» without its accent is the same word to the game.
		const [issue, ...rest] = check([...two, earlier(6, { Tres: ["record"] })]);
		expect(rest).toEqual([]);
		expect(issue?.words).toEqual(["Piano", "Récord", "Molde"]);
		expect(issue?.message).toBe(
			'3 entries were already used in earlier puzzles, and at most 2 may be: "Piano" (#3, #5), "Récord" (#6), "Molde" (#5). Replace at least 1 of them.',
		);
	});

	it("does not take a no-break space for another word", () => {
		const candidate = structuredClone(SAMPLE_ARCHITECT_OUTPUT);
		groupAt(candidate, 0).words[0] = "Arpa de boca";
		const puzzles = [earlier(3, { Uno: ["arpa\u00a0de\u00a0boca"] })];
		expect(check(puzzles, candidate, { max: 0 })[0]?.words).toEqual([
			"Arpa de boca",
		]);
	});

	it("takes the limit from its caller", () => {
		const one = [earlier(3, { Uno: ["Piano"] })];
		expect(check(one, undefined, { max: 0 })).toHaveLength(1);
		expect(check(one, undefined, { max: 1 })).toEqual([]);
	});

	it("compares pictograms with pictograms, by glyph or by name, and categories across both kinds", () => {
		const candidate = SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT;
		const words = earlier(2, {
			FRUTAS: ["manzana", "plátano", "uvas", "fresa"],
		});
		const pictures = earlier(
			8,
			{ "Pez ___": ["🍎", "🐁", "🚀"] },
			{ "🍎": "manzana roja", "🐁": "ratón", "🚀": "nave" },
		);
		const issues = check([words, pictures], candidate, { tiles: "pictogram" });
		expect(issues.map((issue) => issue.code)).toEqual([
			"category-reused",
			"words-reused",
		]);
		expect(issues[0]?.message).toContain('puzzle #2 as "FRUTAS"');
		// 🍎 and 🚀 by glyph, 🐭 by its name; the four fruit words of #2 do not count.
		expect(issues[1]?.message).toContain(
			'3 entries were already used in earlier puzzles, and at most 2 may be: "🍎 manzana" (#8), "🐭 ratón" (#8), "🚀 cohete" (#8).',
		);
		// Nor do pictures count against a text puzzle.
		expect(usedContent([words, pictures], "text", DAY).entries).toHaveLength(4);
	});

	it("counts words whatever their month", () => {
		const words = { Uno: ["Piano", "Récord", "Molde"] };
		const december = earlier(3, words, undefined, "2026-12-15");
		expect(check([december]).map(({ code }) => code)).toEqual(["words-reused"]);
	});

	it("refuses four pictures that were one group in any month, by glyph or by name, and lets three come back", () => {
		const labels = { "🐁": "ratón", "🐶": "perro", "🐱": "gato" };
		const group = (last: string) =>
			earlier(
				8,
				{ "Cuatro patas": ["🐁", "🐶", "🐱", last] },
				{ ...labels, [last]: last === "🐰" ? "conejo" : "oso" },
				"2026-12-15",
			);
		const pictures = { tiles: "pictogram" as const };
		const candidate = SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT;
		expect(check([group("🐰")], candidate, pictures)).toEqual([
			{
				code: "group-reused",
				difficulty: "green",
				words: ["🐶", "🐱", "🐭", "🐰"],
				message:
					'The four entries of "Mascotas" (green) were already one group in puzzle #8, "Cuatro patas". Build this group with others.',
			},
		]);
		expect(check([group("🐻")], candidate, pictures)).toEqual([]);
	});

	it("does not take two new pictures for the same old one", () => {
		// #8 had one mouse; the candidate has one by its glyph and another by its name.
		const old = earlier(
			8,
			{ "Cuatro patas": ["🐭", "🐶", "🐱", "🐻"] },
			{ "🐭": "ratón", "🐶": "perro", "🐱": "gato", "🐻": "oso" },
			"2026-12-15",
		);
		const candidate = structuredClone(SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT);
		groupAt(candidate, 1).words = ["🐶", "🐱", "🐭", "🐁"];
		candidate.labels = [
			{ glyph: "🐶", label: "perro" },
			{ glyph: "🐱", label: "gato" },
			{ glyph: "🐭", label: "ratoncito" },
			{ glyph: "🐁", label: "ratón" },
		];
		const codes = check([old], candidate, { tiles: "pictogram" });
		expect(codes.map(({ code }) => code)).toEqual([]);
	});

	it("rejects a category that a reviewer turned down, however it is written, and says why", () => {
		const used = usedContent([], "text", DAY, [
			{ idea: "¡ROMPER él...!", reason: "No se dice en México." },
			{ idea: "Cosas que se rompen", reason: "Muy abierta." },
		]);
		expect(repeatIssues(SAMPLE_ARCHITECT_OUTPUT, used, 2)).toEqual([
			{
				code: "idea-rejected",
				difficulty: "purple",
				message:
					'Category "Romper el ___" (purple) was turned down by a reviewer ("No se dice en México."). Build this group on a different idea.',
			},
		]);
	});

	it("reports repeats next to structural problems, so one retry can fix both", () => {
		const broken = structuredClone(SAMPLE_ARCHITECT_OUTPUT);
		groupAt(broken, 0).words.pop();
		const { ok, issues } = validateStructure(broken, {
			repeats: {
				used: usedContent(
					[earlier(4, { "tienen teclas": ["x"] })],
					"text",
					DAY,
				),
				maxReusedWords: 2,
			},
		});
		expect(ok).toBe(false);
		const codes = issues.map((issue) => issue.code);
		expect(codes).toContain("group-size");
		expect(codes).toContain("category-reused");
	});
});
