import { afterEach, describe, expect, it, vi } from "vitest";
import { pictogramPuzzle, testPuzzle } from "./fixtures";
import { emojiGrid, SITE_URL, share, shareText } from "./share";

describe("shareText", () => {
	it("renders the puzzle number and one emoji row per guess", () => {
		const rows = [
			["yellow", "yellow", "yellow", "purple"],
			["green", "green", "green", "green"],
			["purple", "purple", "purple", "purple"],
		] as const;
		expect(emojiGrid(rows)).toBe("🟨🟨🟨🟪\n🟩🟩🟩🟩\n🟪🟪🟪🟪");
		expect(
			shareText({ ...testPuzzle, id: 12, difficulty: "hard" }, rows, 0),
		).toBe(
			`Conexiones #12\nDificultad: difícil\n🟨🟨🟨🟪\n🟩🟩🟩🟩\n🟪🟪🟪🟪\n${SITE_URL}`,
		);
	});

	it("names the puzzle's tier in Spanish", () => {
		const rows = [["green", "green", "green", "green"]] as const;
		expect(
			shareText({ ...testPuzzle, id: 3, difficulty: "easy" }, rows, 0),
		).toContain("\nDificultad: fácil\n");
		expect(
			shareText({ ...testPuzzle, id: 3, difficulty: "medium" }, rows, 0),
		).toContain("\nDificultad: media\n");
	});

	it("marks a pictogram puzzle in the header line and keeps the grid", () => {
		const rows = [["blue", "blue", "blue", "blue"]] as const;
		expect(
			shareText({ ...pictogramPuzzle, id: 8, difficulty: "medium" }, rows, 0),
		).toBe(
			`Conexiones #8 · Pictogramas\nDificultad: media\n🟦🟦🟦🟦\n${SITE_URL}`,
		);
	});

	it("says how many tips were used, and nothing else about them", () => {
		const rows = [["green", "green", "green", "green"]] as const;
		const text = (tips: number) =>
			shareText({ ...testPuzzle, id: 3, difficulty: "easy" }, rows, tips);
		expect(text(2)).toBe(
			`Conexiones #3\nDificultad: fácil\nPistas usadas: 2\n🟩🟩🟩🟩\n${SITE_URL}`,
		);
		expect(text(0)).not.toContain("Pista");
	});

	it("names a kids puzzle by its day and leads to the kids section", () => {
		const rows = [["green", "green", "green", "green"]] as const;
		for (const puzzle of [testPuzzle, pictogramPuzzle])
			expect(
				shareText({ ...puzzle, audience: "kids", difficulty: "easy" }, rows, 1),
			).toBe(
				`Conexiones para niños · 1 de diciembre\nPistas usadas: 1\n🟩🟩🟩🟩\n${SITE_URL}ninos`,
			);
	});
});

describe("share", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	/** A device whose share window, if it has one, and clipboard end like this. */
	function device({
		shares,
		copies = async () => {},
	}: {
		shares?: () => Promise<void>;
		copies?: () => Promise<void>;
	}) {
		const writeText = vi.fn(copies);
		vi.stubGlobal("navigator", {
			...(shares && { share: vi.fn(shares) }),
			clipboard: { writeText },
		});
		return writeText;
	}
	const fails = (name: string) => () =>
		Promise.reject(new DOMException("", name));

	it("shares with the device's window, and copies nothing", async () => {
		const writeText = device({ shares: async () => {} });
		expect(await share("text")).toBe("shared");
		expect(navigator.share).toHaveBeenCalledWith({ text: "text" });
		expect(writeText).not.toHaveBeenCalled();
	});

	it("knows a window that the player closed from a failure, and copies nothing", async () => {
		const writeText = device({ shares: fails("AbortError") });
		expect(await share("text")).toBe("closed");
		expect(writeText).not.toHaveBeenCalled();
	});

	it("copies on a device without that window, or when it fails", async () => {
		for (const shares of [undefined, fails("NotAllowedError")]) {
			const writeText = device({ shares });
			expect(await share("text")).toBe("copied");
			expect(writeText).toHaveBeenCalledWith("text");
		}
	});

	it("says that it failed when nothing works", async () => {
		const copies = fails("NotAllowedError");
		device({ copies });
		expect(await share("text")).toBe("failed");
		device({ shares: fails("DataError"), copies });
		expect(await share("text")).toBe("failed");
	});
});
