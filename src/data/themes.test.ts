import { describe, expect, it } from "vitest";
import { THEME_IDS, THEMES, themeOfDay } from "./themes";

describe("themes", () => {
	it("start with Navidad, Año Nuevo and Día de Reyes", () => {
		expect(THEME_IDS.map((id) => THEMES[id].name)).toEqual(
			expect.arrayContaining(["Navidad", "Año Nuevo", "Día de Reyes"]),
		);
	});

	it.each(THEME_IDS)(
		"%s can be typed as --theme and its colors are #rrggbb",
		(id) => {
			const { name, subject, color } = THEMES[id];
			expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
			expect(name.trim()).not.toBe("");
			expect(subject.trim()).not.toBe("");
			// Whether they can be seen is `src/components/contrast.test.ts`.
			for (const value of Object.values(color))
				expect(value).toMatch(/^#[0-9a-f]{6}$/);
		},
	);

	it("keep days of their own, and no two the same one", () => {
		const days = THEME_IDS.flatMap((id) => THEMES[id].days);
		for (const day of days)
			expect(new Date(`2028-${day}`).toISOString().slice(5, 10)).toBe(day);
		expect(new Set(days).size).toBe(days.length);
	});

	it("are the themes of their days, every year", () => {
		expect(themeOfDay("2026-12-24")).toBe("navidad");
		expect(themeOfDay("2027-12-25")).toBe("navidad");
		expect(themeOfDay("2026-12-31")).toBe("ano-nuevo");
		expect(themeOfDay("2027-01-01")).toBe("ano-nuevo");
		expect(themeOfDay("2027-01-06")).toBe("dia-de-reyes");
		for (const plain of [
			"2026-12-23",
			"2026-12-26",
			"2027-01-05",
			"2027-01-07",
		])
			expect(themeOfDay(plain)).toBeUndefined();
	});
});
