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
		expect(shareText(12, rows)).toBe(
			`Conexiones #12\n🟨🟨🟨🟪\n🟩🟩🟩🟩\n🟪🟪🟪🟪\n${SITE_URL}`,
		);
	});
});
