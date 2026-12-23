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
		expect(shareText({ id: 12, difficulty: "hard" }, rows)).toBe(
			`Conexiones #12\nDificultad: difícil\n🟨🟨🟨🟪\n🟩🟩🟩🟩\n🟪🟪🟪🟪\n${SITE_URL}`,
		);
	});

	it("names the puzzle's tier in Spanish", () => {
		const rows = [["green", "green", "green", "green"]] as const;
		expect(shareText({ id: 3, difficulty: "easy" }, rows)).toContain(
			"\nDificultad: fácil\n",
		);
		expect(shareText({ id: 3, difficulty: "medium" }, rows)).toContain(
			"\nDificultad: media\n",
		);
	});
});
