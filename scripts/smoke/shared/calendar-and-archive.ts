// The marks, the days of the home page, the calendar and the archive.

import type { Locator, Page } from "playwright";
import {
	type ArchiveFilter,
	DIFFICULTY_TIERS,
	type DifficultyTier,
	type Puzzle,
	TIER_NAMES,
} from "../../../src/data/schema.ts";
import { THEMES } from "../../../src/data/themes.ts";
import {
	longDayName,
	type Month,
	monthName,
	monthOf,
} from "../../../src/game/calendar.ts";
import { currentDate, dayOf, puzzlesOn } from "../../../src/game/daily.ts";
import { BASE } from "../../pages-server.ts";
import { expect, ORIGIN, sleep, untilCount } from "./basics.ts";
import { dates, playable } from "./puzzles.ts";

/** The chip for a filter reads `Fácil`, `Media`, `Difícil`, `Pictogramas`. */
export const chipFor = (filter: ArchiveFilter) =>
	new RegExp(
		`^${filter === "pictogram" ? "Pictogramas" : TIER_NAMES[filter]}$`,
		"i",
	);
const meterName = (tier: DifficultyTier) => `Dificultad: ${TIER_NAMES[tier]}`;

/** What the mark next to a puzzle's number is called: its tier, or `Pictogramas`. */
export const markName = (p: Puzzle) =>
	p.tiles === "pictogram" ? "Pictogramas" : meterName(p.difficulty);

/**
 * Asserts the mark next to the puzzle number in `scope`: its name and tooltip,
 * its tier, and one lit bar per tier step, or the icon and no bars on a
 * pictogram puzzle.
 */
export async function expectMark(scope: Page | Locator, p: Puzzle) {
	const tier = p.difficulty;
	const meter = scope.getByRole("img", { name: markName(p), exact: true });
	await meter.waitFor();
	expect(
		(await scope
			.getByRole("img", { name: /^(Dificultad: |Pictogramas$)/ })
			.count()) === 1,
		`#${p.id} should carry one mark, ${markName(p)}`,
	);
	expect(
		(await meter.getAttribute("title")) === markName(p),
		`the mark's tooltip should read ${markName(p)}`,
	);
	expect(
		(await meter.getAttribute("data-tier")) === tier,
		`the meter should carry tier ${tier}`,
	);
	const bars = await meter
		.locator("[data-lit]")
		.evaluateAll((els) => els.map((el) => el.getAttribute("data-lit")));
	if (p.tiles === "pictogram") {
		expect(
			bars.length === 0 && (await meter.locator("svg").isVisible()),
			`a pictogram puzzle should show the icon and no bars, got ${bars.length} bars`,
		);
		return meter;
	}
	const lit = bars.filter((value) => value === "true").length;
	expect(
		bars.length === 3 && lit === DIFFICULTY_TIERS.indexOf(tier) + 1,
		`a ${tier} meter should light ${DIFFICULTY_TIERS.indexOf(tier) + 1} of 3 bars, got ${lit} of ${bars.length}`,
	);
	return meter;
}

/** Asserts the theme's icon next to the puzzle number in `scope`, or that a puzzle without a theme has none. */
export async function expectTheme(
	scope: Page | Locator,
	p: Puzzle,
	printed: boolean,
) {
	const marks = scope.getByRole("img", { name: /^Tema: / });
	if (!p.theme) {
		expect((await marks.count()) === 0, `#${p.id} should show no theme`);
		return;
	}
	const { name } = THEMES[p.theme];
	const mark = scope.getByRole("img", { name: `Tema: ${name}`, exact: true });
	await mark.waitFor();
	expect((await marks.count()) === 1, `#${p.id} should show one theme`);
	expect(
		(await mark.getAttribute("title")) === `Tema: ${name}` &&
			(await mark.locator("svg").isVisible()),
		`the theme's icon should be drawn and carry its name as tooltip`,
	);
	expect(
		(await mark.innerText()).trim() === (printed ? name : ""),
		`${name} should ${printed ? "" : "not "}be printed beside its icon`,
	);
}

/** The archive's list: under each day's title, a list of rows. */
export const archiveList = (page: Page) =>
	page.getByRole("region", { name: "Rompecabezas abiertos" });

/** The archive at the month that has the puzzle. */
export const archiveOf = ({ date }: Puzzle) =>
	`${ORIGIN}${BASE}/archivo?mes=${monthOf(date)}`;

/** The puzzles that the archive lists in a month. */
export const inMonth = (puzzles: readonly Puzzle[], month: Month) =>
	puzzles.filter(({ date }) => monthOf(date) === month);

/**
 * Asserts that the archive lists the month's puzzles among these and no other,
 * by day from the newest, with `Hoy` and the tint on the block of `today` and
 * nowhere else, or that it says that the month has none.
 */
export async function expectArchiveDays(
	page: Page,
	puzzles: readonly Puzzle[],
	today: number,
	when: string,
	month = monthOf(currentDate(playable, today) ?? (dates[0] as string)),
) {
	const listed = inMonth(puzzles, month);
	const expected = dates
		.toReversed()
		.map((date) => ({ date, day: puzzlesOn(listed, date) }))
		.filter(({ day }) => day.length > 0)
		.map(
			({ date, day }) =>
				`${longDayName(date)}${dayOf(date) === today ? " Hoy (tinted)" : ""}: ${day.map((p) => `#${p.id}`).join(" ")}`,
		)
		.join("\n");
	const list = archiveList(page);
	const none = list.getByText(
		/^No hay rompecabezas abiertos.* en \S+ de \d+\.$/,
	);
	await list.getByRole("listitem").or(none).first().waitFor();
	const titles = list.getByRole("heading", { level: 3 });
	const read = async () => {
		const days = await titles.evaluateAll((all) =>
			all.map((title) => {
				const block = title.parentElement as HTMLElement;
				const tinted =
					getComputedStyle(block).backgroundColor !==
					getComputedStyle(block.parentElement as HTMLElement).backgroundColor;
				const rows = document.querySelectorAll(
					`ol[aria-labelledby="${title.id}"] > li`,
				);
				const numbers = [...rows].map((row) => row.textContent?.match(/#\d+/));
				return `${title.textContent?.trim()}${tinted ? " (tinted)" : ""}: ${numbers.join(" ")}`;
			}),
		);
		return days.join("\n");
	};
	let shown = await read();
	// It changes a moment after the URL does.
	for (let i = 0; i < 100 && shown !== expected; i++) {
		await sleep(50);
		shown = await read();
	}
	expect(
		shown === expected,
		`the archive ${when} should list:\n${expected}\ngot:\n${shown}`,
	);
	expect(
		(await list.getByRole("listitem").count()) === listed.length &&
			(await list.getByRole("listitem").getByText("Hoy").count()) === 0,
		`every row should be under its day's title, and none say Hoy ${when}`,
	);
	expect(
		(await none.count()) === (listed.length === 0 ? 1 : 0),
		`the archive should say so when ${monthName(month)} has no puzzle, and only then ${when}`,
	);
}

/** Everything wrong with the calendar's layout right now: a day whose number, icon or marks leave its box or touch each other. */
export function calendarLayoutProblems(): string[] {
	const problems: string[] = [];
	for (const cell of document.querySelectorAll<HTMLElement>("table td > *")) {
		const box = cell.getBoundingClientRect();
		const [head, marks] = cell.firstElementChild?.children ?? [];
		const parts = [...(head?.children ?? []), ...(marks?.children ?? [])].map(
			(el) => el.getBoundingClientRect(),
		);
		const day = head?.textContent;
		parts.forEach((part, i) => {
			if (
				part.left < box.left ||
				part.right > box.right ||
				part.top < box.top ||
				part.bottom > box.bottom
			)
				problems.push(`part ${i + 1} of day ${day} leaves its box`);
			for (const other of parts.slice(i + 1))
				if (
					part.right > other.left &&
					other.right > part.left &&
					part.bottom > other.top &&
					other.bottom > part.top
				)
					problems.push(`part ${i + 1} of day ${day} touches another`);
		});
	}
	return problems;
}

/** The switch between a day's puzzles. */
export function daySwitch(page: Page): Locator {
	return page.getByRole("navigation", { name: /^Rompecabezas del / });
}

/** The calendar's square of a date, which says everything it shows. */
export function calendarDay(page: Page, date: string): Locator {
	return page
		.getByRole("grid")
		.locator("td")
		.filter({
			has: page.locator(`[data-date="${date}"]`),
		})
		.or(page.getByRole("grid").locator(`td[data-date="${date}"]`));
}

export function lockedNotice(page: Page): Locator {
	return page.getByText(/^Se abre a la medianoche, al empezar el /);
}

/** A built page without its puzzle's number and the files of its month: what is in the puzzle, and the pictures so far. */
export function shapeOf(html: string): string {
	return html
		.replace(/<link rel="preload" as="font"[^>]*>/g, "")
		.replace(/(puzzles|kids)-\d{4}-\d{2}-[\w-]+\.json/g, "month")
		.replace(/\d+/g, "0");
}

/** The board that a link swapped took the link with it: the focus goes to the new puzzle's heading, where a screen reader goes on. */
export async function untilFocused(page: Page, p: Puzzle, when: string) {
	const heading = page.locator("h1:focus");
	await untilCount(heading, 1, `the focused heading ${when}`);
	expect(
		new RegExp(`#${p.id}$`).test((await heading.textContent()) ?? ""),
		`the focus should be on #${p.id}'s heading ${when}`,
	);
}

/** The home page with this puzzle on the board, whether it is today's or the latest there is. */
export function dailyHeading(page: Page, id: number | undefined): Locator {
	return page.getByRole("heading", {
		name: new RegExp(`^Rompecabezas (de hoy · )?#${id}$`),
	});
}
