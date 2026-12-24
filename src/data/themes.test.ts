import { describe, expect, it } from "vitest";
import { THEME_IDS, THEMES } from "./themes";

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
});
