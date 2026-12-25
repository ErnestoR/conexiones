import { describe, expect, it } from "vitest";
import { entryFinder } from "../src/evaluation/entries.js";
import type { Group } from "../src/schema/puzzle.js";

const group = (...words: string[]): Group => ({
	difficulty: "yellow",
	category: "",
	mechanic: "",
	words,
	explanation: "",
});

describe("entryFinder", () => {
	it("never mixes up two entries that differ only by an accent", () => {
		const find = entryFinder({ groups: [group("Papa", "Papá", "Año")] });
		expect(find("PAPA")).toBe("Papa");
		expect(find("papá")).toBe("Papá");
		expect(find("ANO")).toBe("Año");
		// Neither is written like this, and it could be both.
		expect(find("pápa")).toBeNull();
		expect(find("Mamá")).toBeNull();
	});

	it("takes a picture by its glyph, its name or both, and no part of a name", () => {
		const find = entryFinder({
			groups: [group("🐭", "🐻")],
			labels: [
				{ glyph: "🐭", label: "ratón" },
				{ glyph: "🐻", label: "oso" },
			],
		});
		for (const name of ["🐭", "ratón", "RATON", "🐭 ratón", "🐭 raton"])
			expect(find(name)).toBe("🐭");
		expect(find("oso panda")).toBeNull();
	});
});
