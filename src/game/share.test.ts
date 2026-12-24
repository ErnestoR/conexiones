import { describe, expect, it } from "vitest";
import { emojiGrid, SITE_URL, shareText } from "./share";

describe("shareText", () => {
	it("renders the puzzle number and one emoji row per guess", () => {
		const rows = [
			["yellow", "yellow", "yellow", "purple"],
			["green", "green", "green", "green"],
			["purple", "purple", "purple", "purple"],
		] as const;
		expect(emojiGrid(rows)).toBe("🟨🟨🟨🟪\n🟩🟩🟩🟩\n🟪🟪🟪🟪");
		expect(
			shareText({ id: 12, difficulty: "hard", tiles: "text" }, rows, 0),
		).toBe(
			`Conexiones #12\nDificultad: difícil\n🟨🟨🟨🟪\n🟩🟩🟩🟩\n🟪🟪🟪🟪\n${SITE_URL}`,
		);
	});

	it("names the puzzle's tier in Spanish", () => {
		const rows = [["green", "green", "green", "green"]] as const;
		expect(
			shareText({ id: 3, difficulty: "easy", tiles: "text" }, rows, 0),
		).toContain("\nDificultad: fácil\n");
		expect(
			shareText({ id: 3, difficulty: "medium", tiles: "text" }, rows, 0),
		).toContain("\nDificultad: media\n");
	});

	it("marks a pictogram puzzle in the header line and keeps the grid", () => {
		const rows = [["blue", "blue", "blue", "blue"]] as const;
		expect(
			shareText({ id: 8, difficulty: "medium", tiles: "pictogram" }, rows, 0),
		).toBe(
			`Conexiones #8 · Pictogramas\nDificultad: media\n🟦🟦🟦🟦\n${SITE_URL}`,
		);
	});

	it("says how many tips were used, and nothing else about them", () => {
		const rows = [["green", "green", "green", "green"]] as const;
		const text = (tips: number) =>
			shareText({ id: 3, difficulty: "easy", tiles: "text" }, rows, tips);
		expect(text(2)).toBe(
			`Conexiones #3\nDificultad: fácil\nPistas usadas: 2\n🟩🟩🟩🟩\n${SITE_URL}`,
		);
		expect(text(0)).not.toContain("Pista");
	});
});
