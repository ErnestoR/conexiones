import { describe, expect, it } from "vitest";
import { sceneMs, tutorialScenes } from "./tutorialScenes";

const all = [
	["words", {}, "text"],
	["pictures", {}, "pictogram"],
	["kids words", { audience: "kids" }, "text"],
	["kids pictures", { audience: "kids" }, "pictogram"],
] as const;

describe.each(all)("the tutorial with %s", (_, audience, tiles) => {
	const scenes = tutorialScenes({ ...audience, tiles });
	const ms = (names: readonly string[]) =>
		scenes
			.filter(({ name }) => names.includes(name))
			.reduce((sum, scene) => sum + sceneMs(scene), 0);

	it("gets to its last scene in at most 75 seconds", () => {
		const names = scenes.slice(0, -1).map(({ name }) => name);
		expect(ms(names)).toBeLessThanOrEqual(75_000);
	});

	it("leaves time to read every sentence, and to look at what it did", () => {
		for (const { name, title, text, ...scene } of scenes) {
			const letters = title.length + text.length;
			const perSecond = letters / (sceneMs(scene) / 1000);
			expect(perSecond, name).toBeLessThan(17);
			expect(scene.frames.at(-1)?.ms, name).toBeGreaterThanOrEqual(1300);
		}
	});

	it("gives the kinds of groups the most time", () => {
		const kinds = ms(["start", "yellow", "green", "blue", "purple", "kinds"]);
		expect(kinds).toBeGreaterThan(ms(["clue", "pair", "category"]) * 2);
		expect(kinds).toBeGreaterThan(ms(["calendar", "kids", "end"]) * 1.5);
	});
});

describe("the kids tutorial", () => {
	it("says nothing about the ordinary game", () => {
		for (const tiles of ["text", "pictogram"] as const) {
			const scenes = tutorialScenes({ audience: "kids", tiles });
			expect(scenes.map(({ name }) => name)).not.toContain("kids");
			for (const { text, title, heard } of scenes)
				expect(`${title} ${text} ${heard}`).not.toMatch(
					/archivo|estadística|racha|difícil|juego de palabras/i,
				);
		}
	});
});
