import { describe, expect, it } from "vitest";
import { clueIssues, MAX_CLUE_LENGTH } from "./clues";

const kitchen = {
	category: "Cosas de cocina",
	entries: ["Sartén", "Olla exprés", "Cucharón", "Sal"],
};
const issues = (clue: string, group = kitchen) => clueIssues(clue, group);

describe("clueIssues", () => {
	it("accepts a clue that points at the idea without naming it", () => {
		expect(issues("Piensa en dónde se prepara la cena.")).toEqual([]);
	});

	it("rejects a word of the group, whatever its case, accents, number or gender", () => {
		for (const clue of [
			"Junto a la sartén.",
			"Junto a la SARTEN.",
			"Junto a las sartenes.",
			"Se tapa como una olla.",
			"Todos quieren cucharones.",
		])
			expect(issues(clue), clue).toHaveLength(1);
		const pets = { category: "Mascotas", entries: ["Perro", "Pez", "Gato"] };
		for (const clue of ["Como las perras.", "Nadan los peces.", "Una gata."])
			expect(issues(clue, pets), clue).toHaveLength(1);
	});

	it("rejects a meaningful word of the category and its family, not its grammar", () => {
		for (const clue of [
			"Todo está en la cocina.",
			"En todas las cocinas hay.",
			"Sirven para cocinar.",
			"Las usa un cocinero.",
		])
			expect(issues(clue), clue).toEqual([
				expect.stringContaining('the category "Cosas de cocina"'),
			]);
		expect(issues("Son cosas de todos los días.")).toEqual([]);
	});

	it("reads the word that completes a fill-in category", () => {
		const fillIn = { category: "___ de mano", entries: ["Freno", "Equipaje"] };
		expect(issues("Complétalas con las manos.", fillIn)).toHaveLength(1);
		expect(issues("Les falta algo que tiene cinco dedos.", fillIn)).toEqual([]);
	});

	it("rejects a common word only when it is the whole entry", () => {
		const verbs = { category: "Verbos", entries: ["Son", "Sol"] };
		expect(issues("Lo que son y serán.", verbs)).toHaveLength(1);
		// «solo» is not the feminine or masculine of «sol».
		expect(issues("No solo se leen.", verbs)).toEqual([]);
	});

	it("does not confuse words that only start alike", () => {
		const group = { category: "Prendas", entries: ["Camisa", "Banco"] };
		expect(issues("Se ve al caminar por la banqueta.", group)).toEqual([]);
	});

	it("rejects an empty clue and one that is too long", () => {
		expect(issues("  ")).toEqual(["is empty"]);
		expect(issues("a".repeat(MAX_CLUE_LENGTH))).toEqual([]);
		expect(issues("a".repeat(MAX_CLUE_LENGTH + 1))).toEqual([
			expect.stringContaining("characters"),
		]);
	});
});
