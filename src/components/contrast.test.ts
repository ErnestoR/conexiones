import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { DIFFICULTIES, DIFFICULTY_TIERS } from "~/data/schema";
import { THEME_IDS, THEMES } from "~/data/themes";
import { ROUND_CLASS, SECONDARY_CLASS } from "./Controls";
import { PICTOGRAM_CLASS, TIER_CLASSES, UNLIT_CLASS } from "./difficulty";
import { DIFFICULTY_CLASSES, FOCUS_CLASS } from "./levels";
import { DANGER_CLASS, ITEM_CLASS } from "./Menu";
import { RESULT_CLASSES } from "./ProgressMark";
import { TIP_DISC_CLASS, tileClasses } from "./Tile";
import {
	DAY_ROWS,
	DAY_TITLE,
	type Mode,
	PLAIN_ROW,
	type RowState,
	rowWash,
	TODAY_TINT,
} from "./theme";

/** WCAG 1.4.11: icons and marks against what is painted behind them. */
const MINIMUM = 3;
/** WCAG 1.4.3: text. */
const TEXT_MINIMUM = 4.5;
/** The page's background, in `__root.tsx`. */
const PAGE = "bg-stone-50 dark:bg-stone-900";

const styles = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
/** What the focus ring lies on, inside and outside: `box-shadow` in `styles.css`, in light and dark mode. */
const RING_BED = [
	...styles.matchAll(
		/box-shadow: 0 0 0 var\(--bed, 6px\) var\(--color-([a-z]+-\d+)\)/g,
	),
].map(([, name]) => name as string);

/** Linear red, green and blue, 0 to 1. */
type Color = [number, number, number];

const toLinear = (v: number) =>
	v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const toGamma = (v: number) =>
	v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

/** `#rrggbb`, or `#rrggbbaa` painted over `under`. */
function hex(value: string, under: Color = [0, 0, 0]): Color {
	const [r, g, b, a = 1] = (value.slice(1).match(/../g) ?? []).map(
		(pair) => Number.parseInt(pair, 16) / 255,
	) as [number, number, number, number?];
	// Browsers blend the gamma-encoded channels.
	return [r, g, b].map((channel, i) =>
		toLinear(channel * a + toGamma(under[i] as number) * (1 - a)),
	) as Color;
}

const palette = readFileSync(
	createRequire(import.meta.url).resolve("tailwindcss/theme.css"),
	"utf8",
);

/** A Tailwind palette color, `stone-50`: OKLCH in the stylesheet, clipped to sRGB as the browser does. */
function tailwind(name: string): Color {
	const [, l, c, h] = (
		palette.match(
			new RegExp(`--color-${name}: oklch\\(([\\d.]+)% ([\\d.]+) ([\\d.]+)\\)`),
		) ?? []
	).map(Number);
	if (l === undefined || c === undefined || h === undefined)
		throw new Error(`Tailwind has no color ${name}`);
	const a = c * Math.cos((h * Math.PI) / 180);
	const b = c * Math.sin((h * Math.PI) / 180);
	const L = (l / 100 + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const M = (l / 100 - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const S = (l / 100 - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
		-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
		-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
	].map((channel) => Math.min(1, Math.max(0, channel))) as Color;
}

/**
 * The color some classes give in a mode: `bg-red-600 dark:bg-red-400` is red-400
 * in dark mode, and in both without a `dark:`. `property` picks one when the
 * classes color several things.
 */
function classColor(
	classes: string,
	mode: Mode,
	prefix = "",
	property = "bg|text|border",
): Color {
	const color = (variant: string) =>
		classes
			.split(" ")
			.map(
				(token) =>
					token.match(
						new RegExp(
							`^${variant}${prefix}(?:${property})-([a-z]+-\\d{2,3}|\\[#[0-9a-f]{6}\\])$`,
						),
					)?.[1],
			)
			.find(Boolean);
	const name = (mode === "dark" && color("dark:")) || color("");
	if (!name) throw new Error(`no ${mode} color in "${classes}"`);
	return name.startsWith("[") ? hex(name.slice(1, -1)) : tailwind(name);
}

function contrast(a: Color, b: Color): number {
	const [dark, light] = [a, b]
		.map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b)
		.sort((x, y) => x - y) as [number, number];
	return (light + 0.05) / (dark + 0.05);
}

const MODES: Mode[] = ["light", "dark"];
const STATES: RowState[] = ["rest", "hover"];

/** Every background an archive row can have in a mode, the bare page included. Today's rows have the same ones: the tint around them stays outside. */
function rowBackgrounds(mode: Mode): [string, Color][] {
	const page = classColor(PAGE, mode);
	return [
		["the page", page],
		["a hovered row", classColor(PLAIN_ROW, mode, "hover:")],
		...THEME_IDS.flatMap((id) =>
			STATES.map((state): [string, Color] => [
				`${id}'s row at ${state}`,
				hex(rowWash(id, mode, state), page),
			]),
		),
	];
}

function expectReadable(
	what: string,
	color: Color,
	backgrounds: [string, Color][],
	minimum = MINIMUM,
) {
	for (const [where, background] of backgrounds)
		expect(
			contrast(color, background),
			`${what} on ${where}`,
		).toBeGreaterThanOrEqual(minimum);
}

describe.each(MODES)("in %s mode, at least 3:1", (mode) => {
	const rows = rowBackgrounds(mode);

	it.each(THEME_IDS)("%s's icon", (id) => {
		const { light, dark } = THEMES[id].color;
		expectReadable(`${id}'s icon`, hex(mode === "dark" ? dark : light), [
			...rows,
			...(mode === "dark" ? [["its disc", hex(light)] as [string, Color]] : []),
		]);
	});

	it.each(DIFFICULTY_TIERS)("the lit bars of %s", (tier) => {
		expectReadable("a lit bar", classColor(TIER_CLASSES[tier], mode), rows);
	});

	it("the unlit bars", () => {
		expectReadable("an unlit bar", classColor(UNLIT_CLASS, mode), rows);
	});

	it("the pictogram icon", () => {
		expectReadable("the icon", classColor(PICTOGRAM_CLASS, mode), rows);
	});

	it("the archive's day titles, at least 4.5:1, and the rows under them", () => {
		expectReadable(
			"a day's title",
			classColor(DAY_TITLE, mode),
			[
				["the page", classColor(PAGE, mode)],
				["today's tint", classColor(TODAY_TINT, mode)],
			],
			TEXT_MINIMUM,
		);
		expect(classColor(DAY_ROWS, mode)).toEqual(classColor(PAGE, mode));
	});

	it("the calendar's marks, on every kind of day", () => {
		for (const [result, classes] of Object.entries(RESULT_CLASSES))
			expectReadable(result, classColor(classes, mode), rows);
	});

	it("the pair a tip marks, selected or not", () => {
		for (const selected of [false, true]) {
			const tile = tileClasses(selected, false);
			expectReadable("the dashed line", classColor(tile, mode, "", "text"), [
				[`a tile, selected: ${selected}`, classColor(tile, mode, "", "bg")],
			]);
		}
		const disc = classColor(TIP_DISC_CLASS, mode, "", "bg");
		expectReadable("the bulb", classColor(TIP_DISC_CLASS, mode, "", "text"), [
			["its disc", disc],
		]);
		expectReadable("the disc", disc, [
			["its ring", classColor(TIP_DISC_CLASS, mode, "", "ring")],
		]);
	});

	it("the round buttons, resting or hovered: the menu's and the sound switch", () => {
		expectReadable("the icon", classColor(ROUND_CLASS, mode, "", "text"), [
			["the page", classColor(PAGE, mode)],
			["its hovered box", classColor(ROUND_CLASS, mode, "hover:", "bg")],
		]);
	});

	it("the menu's items, at least 4.5:1, resting or hovered", () => {
		for (const classes of [ITEM_CLASS, DANGER_CLASS])
			expectReadable(
				"an item",
				classColor(classes, mode, "", "text"),
				[
					["the menu", classColor(PAGE, mode)],
					["its hovered box", classColor(classes, mode, "hover:", "bg")],
				],
				TEXT_MINIMUM,
			);
	});

	it("the ring of the keyboard's focus", () => {
		const name = FOCUS_CLASS.split(" ")
			.at(mode === "dark" ? 1 : 0)
			?.match(/--color-([a-z]+-\d+)/)?.[1] as string;
		const ring = tailwind(name);
		const bed = tailwind(RING_BED.at(mode === "dark" ? 1 : 0) as string);
		expect(bed, "it lies on the page's color").toEqual(classColor(PAGE, mode));
		const tile = tileClasses(false, false);
		expectReadable("the ring", ring, [
			["what it lies on", bed],
			...rows,
			["today's tint", classColor(TODAY_TINT, mode)],
			["a tile", classColor(tile, mode, "", "bg")],
			["a button", classColor(SECONDARY_CLASS, mode, "hover:", "bg")],
			// In dark mode nothing is 3:1 on the page, a tile and a bar: there, as on a selected tile, it takes the bed.
			...(mode === "light"
				? DIFFICULTIES.map((group): [string, Color] => [
						`the ${group} bar`,
						classColor(DIFFICULTY_CLASSES[group], mode),
					])
				: []),
		]);
	});

	it("selected text, at least 4.5:1, on the page and on every bar", () => {
		// The page's, and then what dark mode changes.
		const selection = [...styles.matchAll(/::selection \{\s*@apply ([^;]+);/g)]
			.map(([, classes], i) => (i ? `dark:${classes}` : classes))
			.join(" ");
		const back = classColor(selection, mode, "", "bg");
		expectReadable(
			"the text",
			classColor(selection, mode, "", "text"),
			[["its selection", back]],
			TEXT_MINIMUM,
		);
		expectReadable(
			"the selection",
			back,
			DIFFICULTIES.map((group) => [
				`the ${group} bar`,
				classColor(DIFFICULTY_CLASSES[group], mode),
			]),
		);
	});

	it("the outlined buttons, `Pista` among them", () => {
		const border = classColor(SECONDARY_CLASS, mode, "", "border");
		expectReadable("the border", border, [
			["the page", classColor(PAGE, mode)],
			["a hovered button", classColor(SECONDARY_CLASS, mode, "hover:", "bg")],
		]);
	});
});
