import { describe, expect, it } from "vitest";
import { pictogramPuzzle, testPuzzle } from "~/game/fixtures";
import {
	filenameForId,
	idFromFilename,
	normalizeEntry,
	normalizeWord,
	type PictogramPuzzle,
	puzzleSchema,
	validatePuzzleFile,
	validatePuzzleFiles,
} from "./schema";

type Patch = Partial<(typeof testPuzzle)["groups"][number]>;

function withGroup(index: number, patch: Patch) {
	const groups = testPuzzle.groups.map((g, i) =>
		i === index ? { ...g, ...patch } : g,
	);
	return { ...testPuzzle, groups };
}

const messages = (file: string, raw: unknown) =>
	validatePuzzleFile(file, raw).map((i) => i.message);

describe("validatePuzzleFile", () => {
	it("accepts a well-formed puzzle whose id matches its file name", () => {
		expect(validatePuzzleFile("001.json", testPuzzle)).toEqual([]);
		expect(validatePuzzleFile("puzzles/001.json", testPuzzle)).toEqual([]);
	});

	it("requires the id to match the zero-padded file name", () => {
		expect(messages("002.json", testPuzzle)).toEqual([
			"id 1 does not match file name (expected 2)",
		]);
		expect(messages("1.json", testPuzzle)).toEqual([
			expect.stringContaining("zero-padded 3-digit"),
		]);
		expect(idFromFilename("puzzles/042.json")).toBe(42);
		expect(idFromFilename("nope.json")).toBeNull();
		expect(filenameForId(7)).toBe("007.json");
	});

	it("rejects duplicate words, including accent and case variants", () => {
		const dup = withGroup(1, { words: ["Rojo", "Verde", "Azul", "PERA"] });
		expect(messages("001.json", dup)).toEqual([
			'"Pera" appears in more than one group (yellow, green).',
			"Entries in groups but missing from the board: PERA.",
			"Entries on the board that belong to no group: Negro.",
		]);
		const twice = withGroup(0, { words: ["Manzana", "Pera", "Uva", "Uva"] });
		expect(messages("001.json", twice)).toContainEqual(
			'Duplicate entries after normalization: "Uva", "Uva".',
		);
		const accent = withGroup(1, {
			words: ["Rojo", "Verde", "Azul", "Jupiter"],
		});
		expect(messages("001.json", accent)).toContainEqual(
			expect.stringContaining("differ only by accents: Jupiter, Júpiter."),
		);
	});

	it("compares words without accents, and spellings with them", () => {
		expect(normalizeWord("Júpiter")).toBe("jupiter");
		expect(normalizeEntry("  Media   LUNA ")).toBe("media luna");
		expect(normalizeEntry("Júpiter".normalize("NFD"))).toBe("júpiter");
		expect(normalizeEntry("SI")).not.toBe(normalizeEntry("SÍ"));
		expect(normalizeEntry("☎️")).toBe("☎");
	});

	it("requires the grid to be a permutation of the group words", () => {
		const grid = {
			...testPuzzle,
			words: [...testPuzzle.words.slice(0, 15), "Banana"],
		};
		expect(messages("001.json", grid)).toEqual([
			"Entries in groups but missing from the board: Hierro.",
			"Entries on the board that belong to no group: Banana.",
		]);
		const shuffled = { ...testPuzzle, words: [...testPuzzle.words].reverse() };
		expect(messages("001.json", shuffled)).toEqual([]);
	});

	it("requires the four difficulties in order and distinct categories", () => {
		const swapped = {
			...testPuzzle,
			groups: [
				testPuzzle.groups[1],
				testPuzzle.groups[0],
				testPuzzle.groups[2],
				testPuzzle.groups[3],
			],
		};
		expect(messages("001.json", swapped)).toEqual([
			expect.stringContaining(
				"groups must be in order yellow, green, blue, purple",
			),
		]);
		const repeated = withGroup(1, { difficulty: "yellow" });
		expect(messages("001.json", repeated)).toContainEqual(
			expect.stringContaining("groups must be in order"),
		);
		const categories = withGroup(1, { category: "frutas" });
		expect(messages("001.json", categories)).toEqual([
			'Category "Frutas" is used by more than one group.',
		]);
	});

	it("rejects empty strings, stray whitespace and non-NFC text", () => {
		const empty = withGroup(0, { explanation: "" });
		expect(messages("001.json", empty)).toEqual([
			expect.stringContaining("groups.0.explanation"),
		]);
		const spaced = withGroup(0, { category: "Frutas " });
		expect(messages("001.json", spaced)).toEqual([
			expect.stringContaining("surrounding whitespace"),
		]);
		const nfd = withGroup(2, {
			words: ["Marte", "Venus", "Tierra", "Júpiter".normalize("NFD")],
		});
		expect(messages("001.json", nfd)).toContainEqual(
			expect.stringContaining("not NFC-normalized"),
		);
	});

	it("rejects misdirections that name words outside the puzzle", () => {
		const stray = {
			...testPuzzle,
			misdirections: [
				{
					apparentCategory: "X",
					words: ["Banana"],
					type: "near-miss",
					explanation: "Y",
				},
			],
		};
		expect(messages("001.json", stray)).toEqual([
			'Misdirection "X" references entries that are not on the board: Banana.',
		]);
	});

	it("requires a known difficulty tier", () => {
		for (const difficulty of ["easy", "medium", "hard"] as const)
			expect(messages("001.json", { ...testPuzzle, difficulty })).toEqual([]);
		expect(
			messages("001.json", { ...testPuzzle, difficulty: "brutal" }),
		).toEqual([expect.stringContaining("difficulty")]);
		expect(messages("001.json", { ...testPuzzle, difficulty: "Hard" })).toEqual(
			[expect.stringContaining("difficulty")],
		);
	});

	it("reports schema errors for malformed input", () => {
		expect(messages("001.json", { id: 1 })).not.toEqual([]);
		expect(messages("001.json", null)).toEqual([
			expect.stringContaining("(root)"),
		]);
	});
});

describe("validatePuzzleFiles", () => {
	it("flags ids reused across files", () => {
		const issues = validatePuzzleFiles([
			{ file: "001.json", data: testPuzzle },
			{ file: "002.json", data: testPuzzle },
		]);
		expect(issues.map((i) => `${i.file}: ${i.message}`)).toEqual([
			"002.json: id 1 does not match file name (expected 2)",
			"002.json: id 1 is already used by 001.json",
		]);
	});
});

describe("event puzzles", () => {
	const event = { ...testPuzzle, theme: "navidad", date: "2026-12-25" };

	it("carry a theme, and a date when they have a day", () => {
		expect(messages("001.json", event)).toEqual([]);
		expect(messages("001.json", { ...testPuzzle, theme: "navidad" })).toEqual(
			[],
		);
		expect(
			messages("002.json", { ...pictogramPuzzle, theme: "dia-de-reyes" }),
		).toEqual([]);
	});

	it("reject an unknown theme", () => {
		expect(messages("001.json", { ...event, theme: "pascua" })).toEqual([
			expect.stringContaining(
				'theme: unknown theme "pascua"; themes.json has navidad, ',
			),
		]);
	});

	it("reject a date that is not a calendar day", () => {
		for (const date of ["2026-02-30", "2026-12-5", "25/12/2026", "12-25", ""])
			expect(messages("001.json", { ...event, date })).toEqual([
				expect.stringMatching(/^date: /),
			]);
	});

	it("reject a date without a theme", () => {
		expect(messages("001.json", { ...testPuzzle, date: "2026-12-25" })).toEqual(
			[expect.stringContaining("needs a theme")],
		);
	});

	it("reject two puzzles on the same day", () => {
		const file = (id: number, patch: object) => ({
			file: filenameForId(id),
			data: { ...event, id, ...patch },
		});
		expect(
			validatePuzzleFiles([file(1, {}), file(2, { theme: "ano-nuevo" })]),
		).toEqual([
			{
				file: "002.json",
				message: "2026-12-25 is already the day of 001.json",
			},
		]);
		expect(
			validatePuzzleFiles([
				file(1, {}),
				file(2, { date: "2027-12-25" }),
				file(3, { date: undefined }),
				file(4, { date: undefined }),
			]),
		).toEqual([]);
	});
});

describe("playablePuzzles", () => {
	it("uses placeholders only while no real puzzle exists", async () => {
		const { isPlaceholderId, playablePuzzles } = await import("./schema");
		expect(isPlaceholderId(899)).toBe(false);
		expect(isPlaceholderId(900)).toBe(true);
		expect(isPlaceholderId(999)).toBe(true);
		expect(isPlaceholderId(1000)).toBe(false);
		const placeholders = [{ id: 901 }, { id: 902 }];
		expect(playablePuzzles(placeholders)).toEqual(placeholders);
		expect(playablePuzzles([{ id: 1 }, ...placeholders, { id: 2 }])).toEqual([
			{ id: 1 },
			{ id: 2 },
		]);
	});
});

describe("pictogram puzzles", () => {
	type Words = PictogramPuzzle["groups"][number]["words"];
	/** The fixture with one glyph swapped everywhere it appears. */
	function replaceGlyph(from: string, to: string): PictogramPuzzle {
		const swap = (word: string) => (word === from ? to : word);
		return {
			...pictogramPuzzle,
			words: pictogramPuzzle.words.map(swap),
			groups: pictogramPuzzle.groups.map((g) => ({
				...g,
				words: g.words.map(swap) as unknown as Words,
			})) as unknown as PictogramPuzzle["groups"],
			labels: Object.fromEntries(
				Object.entries(pictogramPuzzle.labels).map(([glyph, label]) => [
					swap(glyph),
					label,
				]),
			),
			misdirections: pictogramPuzzle.misdirections.map((m) => ({
				...m,
				words: m.words.map(swap),
			})),
		};
	}

	it("accepts the pictogram fixture and reads a file without `tiles` as a text puzzle", () => {
		expect(validatePuzzleFile("002.json", pictogramPuzzle)).toEqual([]);
		const { tiles, ...legacy } = testPuzzle;
		expect(tiles).toBe("text");
		expect(validatePuzzleFile("001.json", legacy)).toEqual([]);
		expect(puzzleSchema.parse(legacy).tiles).toBe("text");
	});

	it("are always medium", () => {
		expect(
			messages("002.json", { ...pictogramPuzzle, difficulty: "hard" }),
		).toEqual(["pictogram puzzles are always medium; got hard"]);
	});

	it("require every entry to be one glyph the font draws", () => {
		expect(messages("002.json", replaceGlyph("🍎", "🍎🍌"))).toEqual([
			expect.stringContaining("2 characters"),
		]);
		expect(messages("002.json", replaceGlyph("🍎", "Pera"))).toEqual([
			expect.stringContaining("4 characters"),
		]);
		expect(messages("002.json", replaceGlyph("🍎", "🐦‍🔥"))).toEqual([
			expect.stringContaining("emoji sequence"),
		]);
		expect(
			messages("002.json", replaceGlyph("🍎", String.fromCodePoint(0x1f7f1))),
		).toEqual([expect.stringContaining("is not in")]);
	});

	it("treat two glyphs that differ only by a presentation selector as duplicates", () => {
		const puzzle = replaceGlyph("🍌", "☎");
		expect(messages("002.json", replaceGlyph("🍎", "☎️"))).toEqual([]);
		expect(
			messages("002.json", {
				...replaceGlyph("🍎", "☎️"),
				words: puzzle.words.map((w) =>
					w === "🍌" ? "☎" : w === "🍎" ? "☎️" : w,
				),
				groups: replaceGlyph("🍎", "☎️").groups.map((g) => ({
					...g,
					words: g.words.map((w) => (w === "🍌" ? "☎" : w)) as unknown as Words,
				})) as unknown as PictogramPuzzle["groups"],
				labels: { ...replaceGlyph("🍎", "☎️").labels, "☎": "teléfono" },
			}),
		).toContainEqual('Duplicate entries after normalization: "☎️", "☎".');
	});

	it("require a non-empty, unique label for every glyph and nothing else", () => {
		const { "🍎": _apple, ...missing } = pictogramPuzzle.labels;
		expect(
			messages("002.json", { ...pictogramPuzzle, labels: missing }),
		).toEqual(['"🍎" has no label; every glyph needs its Spanish name.']);
		expect(
			messages("002.json", {
				...pictogramPuzzle,
				labels: { ...pictogramPuzzle.labels, "🦒": "jirafa" },
			}),
		).toEqual(['Label "jirafa" names "🦒", which is not on the board.']);
		expect(
			messages("002.json", {
				...pictogramPuzzle,
				labels: { ...pictogramPuzzle.labels, "🍌": "Manzana" },
			}),
		).toEqual(['Two glyphs share the label "manzana"; names must be unique.']);
		expect(
			messages("002.json", {
				...pictogramPuzzle,
				labels: { ...pictogramPuzzle.labels, "🍌": "" },
			}),
		).toEqual([expect.stringContaining("labels.🍌")]);
		expect(
			messages("002.json", {
				...pictogramPuzzle,
				labels: { ...pictogramPuzzle.labels, "🍌": " plátano" },
			}),
		).toEqual([expect.stringContaining("surrounding whitespace")]);
	});

	it("never mix words and pictograms", () => {
		expect(
			messages("001.json", { ...testPuzzle, labels: { Pera: "pera" } }),
		).toEqual([expect.stringContaining("pictogram puzzles only")]);
		expect(
			messages("001.json", {
				...testPuzzle,
				words: testPuzzle.words.map((w) => (w === "Pera" ? "🍐" : w)),
				groups: testPuzzle.groups.map((g) => ({
					...g,
					words: g.words.map((w) =>
						w === "Pera" ? "🍐" : w,
					) as unknown as Words,
				})) as unknown as PictogramPuzzle["groups"],
			}),
		).toEqual([expect.stringContaining("never mixes words and pictograms")]);
	});
});
