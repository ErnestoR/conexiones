import { describe, expect, it } from "vitest";
import { THEME_IDS, THEMES } from "./themes";

/** WCAG relative luminance of `#rrggbb`. */
function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((at) => {
		const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
		return channel <= 0.04045
			? channel / 12.92
			: ((channel + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [
		number,
		number,
	];
	return (light + 0.05) / (dark + 0.05);
}

describe("themes", () => {
	it("start with Navidad, Año Nuevo and Día de Reyes", () => {
		expect(THEME_IDS.map((id) => THEMES[id].name)).toEqual(
			expect.arrayContaining(["Navidad", "Año Nuevo", "Día de Reyes"]),
		);
	});

	it.each(THEME_IDS)(
		"%s can be typed as --theme and has a readable icon",
		(id) => {
			const { name, subject, color } = THEMES[id];
			expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
			expect(name.trim()).not.toBe("");
			expect(subject.trim()).not.toBe("");
			// The page's backgrounds, stone-50 and stone-900.
			expect(contrast(color.light, "#fafaf9")).toBeGreaterThan(4.5);
			expect(contrast(color.dark, "#1c1917")).toBeGreaterThan(4.5);
		},
	);
});
