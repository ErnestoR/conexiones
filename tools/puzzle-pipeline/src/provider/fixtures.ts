import type { JudgeOutput } from "../schema/judge.js";
import type { ArchitectOutput } from "../schema/puzzle.js";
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

/** Provider used by `pnpm generate --mock`: always returns the fixture, exact solve. */
export function createFixtureProvider(): MockProvider {
	return createMockProvider({
		architect: [{ output: SAMPLE_ARCHITECT_OUTPUT }],
		solver: [{ output: SAMPLE_SOLVER_OUTPUT_EXACT }],
		judge: [{ output: SAMPLE_JUDGE_OUTPUT_APPROVE }],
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
