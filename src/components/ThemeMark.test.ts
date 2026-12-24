import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import icons from "~/data/theme-icons.json" with { type: "json" };
import { THEME_IDS, THEMES } from "~/data/themes";
import { ThemeMark } from "./ThemeMark";

describe("ThemeMark", () => {
	it.each(THEME_IDS)("draws %s's icon, named for assistive tech", (theme) => {
		const { name, color } = THEMES[theme];
		const html = renderToStaticMarkup(createElement(ThemeMark, { theme }));
		expect(html).toContain(`aria-label="Tema: ${name}"`);
		expect(html).toContain(`title="Tema: ${name}"`);
		expect(html).toContain(icons[theme].path);
		expect(html).toContain(`--theme-light:${color.light}`);
		expect(html).toContain(`--theme-dark:${color.dark}`);
		expect(html).not.toContain(`>${name}</span>`);
	});

	it("prints the name when asked", () => {
		expect(
			renderToStaticMarkup(
				createElement(ThemeMark, { theme: "navidad", showLabel: true }),
			),
		).toContain(">Navidad</span>");
	});
});
