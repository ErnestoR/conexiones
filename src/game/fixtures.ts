import type { Puzzle } from "~/data/schema";

/** A small, obviously-structured puzzle for tests, in the puzzles/NNN.json shape. */
export const testPuzzle: Puzzle = {
	id: 1,
	language: "es-MX",
	difficulty: "easy",
	words: [
		"Rojo",
		"Oro",
		"Pera",
		"Marte",
		"Uva",
		"Plata",
		"Verde",
		"Venus",
		"Manzana",
		"Azul",
		"Cobre",
		"Tierra",
		"Negro",
		"Mango",
		"Júpiter",
		"Hierro",
	],
	groups: [
		{
			difficulty: "yellow",
			category: "Frutas",
			mechanic: "categoría directa",
			words: ["Manzana", "Pera", "Uva", "Mango"],
			explanation: "Todas son frutas.",
		},
		{
			difficulty: "green",
			category: "Colores",
			mechanic: "categoría directa",
			words: ["Rojo", "Verde", "Azul", "Negro"],
			explanation: "Todos son colores.",
		},
		{
			difficulty: "blue",
			category: "Planetas",
			mechanic: "categoría directa",
			words: ["Marte", "Venus", "Tierra", "Júpiter"],
			explanation: "Todos son planetas.",
		},
		{
			difficulty: "purple",
			category: "Metales",
			mechanic: "categoría directa",
			words: ["Oro", "Plata", "Cobre", "Hierro"],
			explanation: "Todos son metales.",
		},
	],
	misdirections: [
		{
			apparentCategory: "Cosas rojas",
			words: ["Rojo", "Manzana", "Marte"],
			type: "near-miss",
			explanation:
				"Tres palabras evocan el rojo pero pertenecen a grupos distintos.",
		},
	],
	validation: {
		uniqueWords: 16,
		alternativeCompleteSolutionsFound: 0,
		confidence: 1,
		editorialNotes: "fixture de pruebas",
	},
};
