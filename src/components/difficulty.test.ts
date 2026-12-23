import { describe, expect, it } from "vitest";
import { DIFFICULTY_TIERS } from "~/data/schema";
import {
	BAR_HEIGHTS,
	TIER_BARS,
	TIER_CLASSES,
	tierLabel,
	UNLIT_CLASS,
} from "./difficulty";
import { DIFFICULTY_CLASSES } from "./levels";

describe("difficulty indicator mapping", () => {
	it("lights one more bar per tier, up to all three", () => {
		expect(DIFFICULTY_TIERS.map((tier) => TIER_BARS[tier])).toEqual([1, 2, 3]);
		expect(BAR_HEIGHTS).toHaveLength(3);
	});

	it("labels each tier in Spanish", () => {
		expect(tierLabel("easy")).toBe("Dificultad: fácil");
		expect(tierLabel("medium")).toBe("Dificultad: media");
		expect(tierLabel("hard")).toBe("Dificultad: difícil");
	});

	it("uses colors distinct from each other and from the group bars", () => {
		const lit = DIFFICULTY_TIERS.map((tier) => TIER_CLASSES[tier]);
		expect(new Set(lit).size).toBe(lit.length);
		const groupColors = Object.values(DIFFICULTY_CLASSES).flatMap((classes) =>
			classes.split(" ").filter((token) => token.startsWith("bg-")),
		);
		for (const classes of [...lit, UNLIT_CLASS]) {
			for (const token of classes.split(" ")) {
				expect(groupColors).not.toContain(token.replace(/^dark:/, ""));
			}
		}
	});
});
