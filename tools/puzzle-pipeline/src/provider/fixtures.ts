import type { JudgeOutput } from "../schema/judge.js";
import type { ArchitectOutput, TileKind } from "../schema/puzzle.js";
import type { SolverOutput } from "../schema/solver.js";
import { createMockProvider, type MockProvider } from "./mock.js";

/**
 * A structurally valid sample puzzle (adapted from the hand-drafted set) used
 * by tests and by `pnpm generate --mock`. It is a fixture, not publication
 * material: `--mock` always implies `--dry-run`.
 */
export const SAMPLE_ARCHITECT_OUTPUT: ArchitectOutput = {
	language: "es-MX",
	difficulty: "hard",
	words: [
		"Piano",
		"Hielo",
		"Guitarra",
		"Fútbol",
		"Calculadora",
		"Silencio",
		"Flauta",
		"Béisbol",
		"Récord",
		"Computadora",
		"Tambor",
		"Baloncesto",
		"Molde",
		"Acordeón",
		"Violín",
		"Voleibol",
	],
	groups: [
		{
			difficulty: "yellow",
			category: "Instrumentos de cuerda, viento y percusión",
			mechanic: "semantic category",
			words: ["Guitarra", "Flauta", "Tambor", "Violín"],
			explanation: "Instrumentos musicales clásicos de una banda escolar.",
		},
		{
			difficulty: "green",
			category: "Deportes de equipo con pelota",
			mechanic: "semantic category",
			words: ["Fútbol", "Béisbol", "Baloncesto", "Voleibol"],
			explanation: "Deportes que se juegan en equipo con una pelota.",
		},
		{
			difficulty: "blue",
			category: "Tienen teclas",
			mechanic: "shared hidden attribute",
			words: ["Piano", "Computadora", "Calculadora", "Acordeón"],
			explanation:
				"Objetos con un teclado; dos de ellos también son instrumentos.",
		},
		{
			difficulty: "purple",
			category: "Romper el ___",
			mechanic: "fill-in expression",
			words: ["Hielo", "Silencio", "Récord", "Molde"],
			explanation: "Completan la expresión «romper el …».",
		},
	],
	misdirections: [
		{
			apparentCategory: "Instrumentos musicales",
			words: ["Piano", "Acordeón", "Guitarra"],
			type: "near-miss",
			explanation:
				"Piano y acordeón son instrumentos, pero pertenecen al grupo de las teclas.",
		},
		{
			apparentCategory: "Cosas del deporte",
			words: ["Récord", "Fútbol", "Béisbol"],
			type: "near-miss",
			explanation: "Récord evoca deportes, pero completa «romper el récord».",
		},
		{
			apparentCategory: "Instrumentos musicales",
			words: ["Guitarra", "Flauta", "Piano", "Acordeón"],
			type: "false-group",
			explanation:
				"Cuatro instrumentos reales, pero elegirlos deja incompleto el grupo de las teclas.",
		},
		{
			apparentCategory: "Instrumentos musicales",
			words: ["Piano"],
			type: "ambiguous",
			explanation: "Instrumento y objeto con teclas.",
		},
		{
			apparentCategory: "Instrumentos musicales",
			words: ["Acordeón"],
			type: "ambiguous",
			explanation: "Instrumento y objeto con teclas.",
		},
		{
			apparentCategory: "Deportes",
			words: ["Récord"],
			type: "ambiguous",
			explanation: "Deporte o expresión «romper el récord».",
		},
		{
			apparentCategory: "Cocina",
			words: ["Molde"],
			type: "ambiguous",
			explanation: "Utensilio de cocina o «romper el molde».",
		},
		{
			apparentCategory: "Sustantivo deportivo",
			words: ["Récord"],
			type: "reinterpretation",
			explanation: "Debe leerse como parte de la expresión «romper el récord».",
		},
	],
	validation: {
		uniqueWords: 16,
		alternativeCompleteSolutionsFound: 0,
		confidence: 0.85,
		editorialNotes: "Fixture de prueba del pipeline.",
	},
};

/** A blind-solver report that finds exactly the intended solution. */
export const SAMPLE_SOLVER_OUTPUT_EXACT: SolverOutput = {
	solution: [
		{
			words: ["GUITARRA", "FLAUTA", "TAMBOR", "VIOLÍN"],
			category: "Instrumentos musicales",
			explanation: "Instrumentos clásicos.",
			confidence: 0.95,
			estimatedDifficulty: "yellow",
		},
		{
			words: ["FÚTBOL", "BÉISBOL", "BALONCESTO", "VOLEIBOL"],
			category: "Deportes de equipo",
			explanation: "Deportes con pelota.",
			confidence: 0.95,
			estimatedDifficulty: "green",
		},
		{
			words: ["PIANO", "COMPUTADORA", "CALCULADORA", "ACORDEÓN"],
			category: "Tienen teclas",
			explanation: "Objetos con teclado.",
			confidence: 0.8,
			estimatedDifficulty: "blue",
		},
		{
			words: ["HIELO", "SILENCIO", "RÉCORD", "MOLDE"],
			category: "Romper el ___",
			explanation: "Completan la expresión.",
			confidence: 0.75,
			estimatedDifficulty: "purple",
		},
	],
	complete: true,
	overallConfidence: 0.85,
	alternativeCompleteSolutions: [],
	redHerrings: [
		{
			words: ["PIANO", "ACORDEÓN", "GUITARRA", "FLAUTA"],
			apparentCategory: "Instrumentos musicales",
			whyRejected: "Dejaría a Computadora y Calculadora sin grupo.",
		},
	],
	obscureWords: [],
	unnaturalExpressions: [],
	invalidCategories: [],
	notes: "Rompecabezas limpio; la trampa de los instrumentos funciona.",
};

export const SAMPLE_JUDGE_OUTPUT_APPROVE: JudgeOutput = {
	alternativeSolutionConfirmed: false,
	confirmedAlternativeSolutions: [],
	invalidCategories: [],
	inconsistentTransformations: [],
	scores: {
		linguisticValidity: 92,
		solutionUniqueness: 90,
		misdirectionQuality: 78,
		categoryOriginality: 70,
		difficultyProgression: 85,
		vocabularyAccessibility: 95,
	},
	keepGroups: ["yellow", "green", "blue", "purple"],
	feedback: "Solid puzzle; the keyboard group carries the misdirection.",
};

/** Glyphs for the pictogram variants: a block the app's font draws whole except U+1F46A, minus the fixture's own. */
const VARIANT_GLYPHS = Array.from({ length: 0xfd }, (_, i) => 0x1f400 + i)
	.filter((codePoint) => codePoint !== 0x1f46a)
	.map((codePoint) => String.fromCodePoint(codePoint));

/**
 * The fixture for a run's tiles as the nth puzzle of a batch, with the solver
 * report that solves it: n = 0 is the sample itself, any other has new entries,
 * labels and category names in the same structure, so a batch of fixtures does
 * not repeat itself (15 of them in the pictogram case).
 */
export function fixtureVariant(
	n: number,
	tiles: TileKind = "text",
): { candidate: ArchitectOutput; solver: SolverOutput } {
	const [candidate, solver] =
		tiles === "pictogram"
			? [
					SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT,
					SAMPLE_PICTOGRAM_SOLVER_OUTPUT_EXACT,
				]
			: [SAMPLE_ARCHITECT_OUTPUT, SAMPLE_SOLVER_OUTPUT_EXACT];
	if (n === 0) {
		return { candidate, solver };
	}
	const glyphs = VARIANT_GLYPHS.filter(
		(glyph) => !candidate.words.includes(glyph),
	);
	const names = new Map<unknown, string>();
	for (const [i, word] of candidate.words.entries()) {
		const name =
			tiles === "pictogram"
				? (glyphs[((n - 1) * candidate.words.length + i) % glyphs.length] ??
					word)
				: `${word} ${n + 1}`;
		names.set(word, name);
		names.set(word.toLocaleUpperCase("es-MX"), name.toLocaleUpperCase("es-MX"));
	}
	for (const name of [
		...candidate.groups.map((group) => group.category),
		...(candidate.labels ?? []).map(({ label }) => label),
	]) {
		names.set(name, `${name} ${n + 1}`);
	}
	const rename = <T>(value: T): T =>
		JSON.parse(JSON.stringify(value), (_, part) => names.get(part) ?? part);
	return { candidate: rename(candidate), solver: rename(solver) };
}

/** Provider used by `pnpm generate --mock`: a new fixture for the run's tiles on every architect call, solved exactly. */
export function createFixtureProvider(tiles: TileKind = "text"): MockProvider {
	return createMockProvider({
		architect: [
			(_, call) => ({ output: fixtureVariant(call, tiles).candidate }),
		],
		solver: [(_, call) => ({ output: fixtureVariant(call, tiles).solver })],
		judge: [
			{ output: { ...SAMPLE_JUDGE_OUTPUT_APPROVE, unfamiliarEntries: [] } },
		],
		repeatLast: true,
		usage: {
			inputTokens: 4200,
			outputTokens: 1800,
			cacheReadInputTokens: 1500,
			cacheCreationInputTokens: 0,
		},
		latencyMs: 5,
		model: "mock-model",
	});
}

/**
 * A structurally valid pictogram candidate: 16 single-code-point emoji that
 * the app's font draws, each with its Spanish name. Fixture material only.
 */
export const SAMPLE_PICTOGRAM_ARCHITECT_OUTPUT: ArchitectOutput = {
	language: "es-MX",
	difficulty: "medium",
	words: [
		"🎸",
		"🍎",
		"🐶",
		"🚗",
		"🍌",
		"🚲",
		"🐱",
		"🎹",
		"🐭",
		"🥁",
		"🍇",
		"🚀",
		"⛵",
		"🍓",
		"🎺",
		"🐰",
	],
	groups: [
		{
			difficulty: "yellow",
			category: "Frutas",
			mechanic: "visual category",
			words: ["🍎", "🍌", "🍇", "🍓"],
			explanation: "Todas son frutas.",
		},
		{
			difficulty: "green",
			category: "Mascotas",
			mechanic: "semantic category",
			words: ["🐶", "🐱", "🐭", "🐰"],
			explanation: "Animales que viven en casa.",
		},
		{
			difficulty: "blue",
			category: "Para viajar",
			mechanic: "shared function",
			words: ["🚗", "🚲", "🚀", "⛵"],
			explanation: "Vehículos de tierra, aire y mar.",
		},
		{
			difficulty: "purple",
			category: "Instrumentos",
			mechanic: "semantic category",
			words: ["🎸", "🎹", "🥁", "🎺"],
			explanation: "Instrumentos musicales.",
		},
	],
	labels: [
		{ glyph: "🍎", label: "manzana" },
		{ glyph: "🍌", label: "plátano" },
		{ glyph: "🍇", label: "uvas" },
		{ glyph: "🍓", label: "fresa" },
		{ glyph: "🐶", label: "perro" },
		{ glyph: "🐱", label: "gato" },
		{ glyph: "🐭", label: "ratón" },
		{ glyph: "🐰", label: "conejo" },
		{ glyph: "🚗", label: "coche" },
		{ glyph: "🚲", label: "bicicleta" },
		{ glyph: "🚀", label: "cohete" },
		{ glyph: "⛵", label: "velero" },
		{ glyph: "🎸", label: "guitarra" },
		{ glyph: "🎹", label: "piano" },
		{ glyph: "🥁", label: "tambor" },
		{ glyph: "🎺", label: "trompeta" },
	],
	misdirections: [
		{
			apparentCategory: "Cosas rojas",
			words: ["🍎", "🍓", "🚗"],
			type: "near-miss",
			explanation: "Tres cosas que suelen ser rojas, sin una cuarta.",
		},
		{
			apparentCategory: "Brillan como metal",
			words: ["🎺", "🚀", "🚗"],
			type: "near-miss",
			explanation: "Tres objetos metálicos de grupos distintos.",
		},
		{
			apparentCategory: "Juguetes",
			words: ["🚗", "🚀", "🐰", "🥁"],
			type: "false-group",
			explanation:
				"Cuatro juguetes clásicos, pero elegirlos rompe tres grupos.",
		},
		{
			apparentCategory: "Cosas rojas",
			words: ["🍎"],
			type: "ambiguous",
			explanation: "Fruta o cosa roja.",
		},
		{
			apparentCategory: "Cosas rojas",
			words: ["🚗"],
			type: "ambiguous",
			explanation: "Vehículo o cosa roja.",
		},
		{
			apparentCategory: "Tienen cuerdas",
			words: ["🎸"],
			type: "ambiguous",
			explanation: "Instrumento o cosa con cuerdas.",
		},
		{
			apparentCategory: "Tienen cuerdas",
			words: ["⛵"],
			type: "ambiguous",
			explanation: "Vehículo o cosa con cuerdas.",
		},
		{
			apparentCategory: "Herramientas",
			words: ["🐱"],
			type: "reinterpretation",
			explanation:
				"Su nombre, gato, también es la herramienta que levanta un coche.",
		},
	],
	validation: {
		uniqueWords: 16,
		alternativeCompleteSolutionsFound: 0,
		confidence: 0.85,
		editorialNotes: "Fixture de prueba del pipeline con pictogramas.",
	},
};

/** A blind-solver report that finds exactly the intended pictogram solution. */
export const SAMPLE_PICTOGRAM_SOLVER_OUTPUT_EXACT: SolverOutput = {
	solution: [
		{
			words: ["🍎", "🍌", "🍇", "🍓"],
			category: "Frutas",
			explanation: "Cuatro frutas.",
			confidence: 0.95,
			estimatedDifficulty: "yellow",
		},
		{
			words: ["🐶", "🐱", "🐭", "🐰"],
			category: "Mascotas",
			explanation: "Animales domésticos.",
			confidence: 0.9,
			estimatedDifficulty: "green",
		},
		{
			words: ["🚗", "🚲", "🚀", "⛵"],
			category: "Vehículos",
			explanation: "Medios de transporte.",
			confidence: 0.85,
			estimatedDifficulty: "blue",
		},
		{
			words: ["🎸", "🎹", "🥁", "🎺"],
			category: "Instrumentos musicales",
			explanation: "Instrumentos.",
			confidence: 0.85,
			estimatedDifficulty: "purple",
		},
	],
	complete: true,
	overallConfidence: 0.85,
	alternativeCompleteSolutions: [],
	redHerrings: [
		{
			words: ["🍎", "🍓", "🚗"],
			apparentCategory: "Cosas rojas",
			whyRejected: "No hay una cuarta cosa roja.",
		},
	],
	obscureWords: [],
	unnaturalExpressions: [],
	invalidCategories: [],
	notes: "Tablero limpio.",
};
