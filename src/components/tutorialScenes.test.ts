import { describe, expect, it } from "vitest";
import { demoFor } from "~/data/demos";
import { countWords, sceneMs, tutorialScenes } from "./tutorialScenes";

const all = [
	["words", {}, "text"],
	["pictures", {}, "pictogram"],
	["kids words", { audience: "kids" }, "text"],
	["kids pictures", { audience: "kids" }, "pictogram"],
] as const;

describe.each(all)("the tutorial with %s", (_, audience, tiles) => {
	const puzzle = { ...audience, tiles };
	const kids = "audience" in audience;
	const scenes = tutorialScenes(puzzle);
	const holdOf = (scene: string) =>
		scenes.find(({ name }) => name === scene)?.frames.at(-1)?.ms;
	const ms = (names: readonly string[]) =>
		scenes
			.filter(({ name }) => names.includes(name))
			.reduce((sum, scene) => sum + sceneMs(scene), 0);

	it("gets to its last scene in at most 75 seconds, or 100 for children", () => {
		const names = scenes.slice(0, -1).map(({ name }) => name);
		expect(ms(names)).toBeLessThanOrEqual(kids ? 100_000 : 75_000);
	});

	it("leaves time to read every sentence, and to look at what it did", () => {
		for (const { name, title, text, ...scene } of scenes) {
			const letters = title.length + text.length;
			const perSecond = letters / (sceneMs(scene) / 1000);
			expect(perSecond, name).toBeLessThan(17);
			expect(scene.frames.at(-1)?.ms, name).toBeGreaterThanOrEqual(1300);
		}
	});

	it("leaves the four that look right in sight before it sends them", () => {
		expect(holdOf("doubt")).toBeGreaterThanOrEqual(3000);
	});

	it("says which one was wrong", () => {
		const oneAway = scenes.find(({ name }) => name === "oneAway");
		expect(oneAway?.text).toContain(demoFor(puzzle).odd);
	});

	it("says at once to choose four and send them", () => {
		expect(scenes[0]?.text).toMatch(/^Busca cuatro .* «Enviar»/);
	});

	it("gives the kinds of groups the most time", () => {
		const kinds = ms(["start", "yellow", "green", "blue", "purple", "kinds"]);
		expect(kinds).toBeGreaterThan(ms(["clue", "pair", "category"]) * 1.5);
		expect(kinds).toBeGreaterThan(ms(["calendar", "kids", "end"]) * 1.5);
	});
});

describe("the kids tutorial", () => {
	it.each(["text", "pictogram"] as const)(
		"with %s can be read at 110 words a minute, once the board stops",
		(tiles) => {
			for (const scene of tutorialScenes({ audience: "kids", tiles })) {
				const still = (scene.frames.at(-1)?.ms ?? 0) / 60_000;
				expect(scene.words / still, scene.name).toBeLessThanOrEqual(110.01);
				expect(scene.words, scene.name).toBeGreaterThanOrEqual(
					countWords(`${scene.title} ${scene.text}`),
				);
			}
		},
	);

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
