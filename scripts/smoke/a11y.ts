import { join } from "node:path";
import axe from "axe-core";
import type { Browser, Locator, Page } from "playwright";
import {
	LOSS_END_SCREEN_MS,
	MOTION,
	TIP_GUARD_MS,
} from "../../src/components/motion.ts";
import {
	ARCHIVE_FILTERS,
	type Puzzle,
	pictogramLabels,
} from "../../src/data/schema.ts";
import {
	longDayName,
	monthName,
	monthOf,
	nextMonth,
} from "../../src/game/calendar.ts";
import { dateOf, dayOf, puzzlesOn } from "../../src/game/daily.ts";
import { BASE, servePages } from "../pages-server.ts";
import { openBrowser } from "../silent-browser.ts";
import {
	boxOf,
	EVIDENCE_DIR,
	expect,
	finishAnimations,
	PHONE,
	ROOT,
	settle,
	sleep,
	until,
	untilCount,
	watched,
} from "./shared/basics.ts";
import {
	archiveList,
	calendarDay,
	chipFor,
} from "./shared/calendar-and-archive.ts";
import {
	expectHeard,
	heardNow,
	recordHeard,
	ringNow,
	untilFocusOn,
} from "./shared/focus.ts";
import {
	categoryText,
	clueText,
	endButton,
	endHeading,
	expectRevealed,
	GUARD_OVER_MS,
	pairText,
	solveAll,
	tipButton,
	tipItems,
} from "./shared/game.ts";
import {
	countSwitch,
	expectAtTop,
	helpButton,
	lookItem,
	menu,
	menuButton,
	openErase,
	openMenu,
	openRules,
	tutorial,
	tutorialButton,
	untilTutorialCloses,
} from "./shared/menu-and-tutorial.ts";
import {
	dates,
	lastDay,
	midnightOf,
	monthEnd,
	noonOf,
	pathOf,
	playable,
	puzzlesFor,
	savedGame,
} from "./shared/puzzles.ts";
import {
	KIDS_TODAY,
	kidsHeading,
	kidsPage,
	ORDINARY_DAY,
	openKidsSite,
} from "./shared/sites.ts";
import {
	breakAt,
	browser,
	LOST_TITLE,
	newVisitor,
	troubleNotice,
	visitorsOf,
} from "./shared/visitors.ts";

/** What `pnpm smoke a11y` runs, in this order. */
export const JOURNEYS = [
	keyboardGameJourney,
	arrowsJourney,
	largeLettersJourney,
	calendarKeysJourney,
	archiveKeysJourney,
	keyboardLossJourney,
	keyboardPagesJourney,
	keyboardMenuJourney,
	focusRingJourney,
	scrollbarJourney,
	axeJourney,
];

/** With the arrows alone, from wherever the focus is on the board or its buttons, to a tile. */
async function arrowTo(page: Page, name: string) {
	for (let i = 0; i < 12; i++) {
		const key = await page.evaluate((name) => {
			const tiles = [
				...document.querySelectorAll<HTMLElement>("main [data-word]"),
			];
			const from = tiles.indexOf(document.activeElement as HTMLElement);
			const to = tiles.findIndex(
				(el) => (el.getAttribute("aria-label") ?? el.textContent) === name,
			);
			const rows = Math.floor(to / 4) - Math.floor(from / 4);
			if (from === -1 || rows < 0) return "ArrowUp";
			if (rows > 0) return "ArrowDown";
			return to === from ? null : to > from ? "ArrowRight" : "ArrowLeft";
		}, name);
		if (!key) return;
		await page.keyboard.press(key);
	}
	throw new Error(`✖ the arrows should reach the tile ${name}`);
}

/** With the arrows alone, to a button under the board. */
async function arrowToButton(page: Page, name: RegExp) {
	for (let i = 0; i < 8; i++) {
		const { on, at, to } = await page.evaluate((source) => {
			const active = document.activeElement as HTMLElement;
			const enviar = [...document.querySelectorAll("main button")].find(
				(el) => el.textContent === "Enviar",
			);
			const row = [
				...(enviar?.parentElement?.parentElement?.querySelectorAll("button") ??
					[]),
			];
			return {
				on: active.dataset.word === undefined ? "button" : "tile",
				at: row.indexOf(active as HTMLButtonElement),
				to: row.findIndex((el) =>
					new RegExp(source).test(el.textContent ?? ""),
				),
			};
		}, name.source);
		if (on === "button" && at === to) return;
		await page.keyboard.press(
			on === "tile" ? "ArrowDown" : to > at ? "ArrowRight" : "ArrowLeft",
		);
	}
	throw new Error(`✖ the arrows should reach the button ${name}`);
}

/** Selects these four, one by one, with `Space` and `Enter` in turn, and goes down to `Enviar`. */
async function pickByKeyboard(page: Page, names: readonly string[]) {
	const board = page.getByLabel("Tablero").first();
	for (const [i, name] of names.entries()) {
		await arrowTo(page, name);
		await page.keyboard.press(i % 2 ? "Enter" : "Space");
		const tile = board.getByRole("button", { name, exact: true });
		await until(
			page,
			() => document.activeElement?.getAttribute("aria-pressed") === "true",
			"the tile to say that it is selected",
		);
		await untilFocusOn(tile, "after it is selected");
	}
	await arrowToButton(page, /^Enviar$/);
}

/** `Tab` goes round and round in the open dialog, both ways, and never to the page behind it. */
async function expectFocusInside(page: Page, what: string) {
	for (const key of ["Tab", "Shift+Tab"])
		for (let i = 0; i < 12; i++) {
			await page.keyboard.press(key);
			expect(
				await page.evaluate(
					() =>
						document.activeElement === document.body ||
						document.activeElement?.closest("dialog:modal") !== null,
				),
				`${key} should stay in ${what}`,
			);
		}
}

function enviarButton(page: Page): Locator {
	return page
		.locator("main")
		.getByRole("button", { name: "Enviar", exact: true });
}

/** The tutorial and the rules by keyboard, from the button that opens them and back to it. */
async function helpByKeyboard(page: Page) {
	await helpButton(page).focus();
	await page.keyboard.press("Enter");
	await tutorial(page).waitFor();
	await expectFocusInside(page, "the tutorial");
	await page.keyboard.press("Escape");
	await untilTutorialCloses(page);
	await untilFocusOn(helpButton(page), "after the tutorial closes");
	await page.keyboard.press("Enter");
	await tutorialButton(page, "Reglas").focus();
	await page.keyboard.press("Enter");
	await tutorial(page).getByText("Con el teclado:").waitFor();
	await expectFocusInside(page, "the rules");
	await page.keyboard.press("Escape");
	await untilTutorialCloses(page);
	await untilFocusOn(helpButton(page), "after the rules close");
}

/** A whole game without a mouse, from the first visit to the end screen: words, pictures and the kids section. The focus is never lost, and a screen reader hears every result once. */
async function keyboardGameJourney() {
	const { pages, themed, ordinary } = await openKidsSite();
	const games = [
		{
			p: ordinary.words,
			day: ORDINARY_DAY - 1,
			reducedMotion: "no-preference",
		},
		{ p: ordinary.pictures, day: ORDINARY_DAY, reducedMotion: "reduce" },
		{ p: themed, day: dayOf(KIDS_TODAY), reducedMotion: "reduce" },
	] as const;
	await Promise.all(
		games.map(async ({ p, day, reducedMotion }) => {
			const context = await newVisitor({ viewport: PHONE, reducedMotion });
			await context.addInitScript(recordHeard);
			const page = watched(await context.newPage());
			await page.clock.setFixedTime(noonOf(day));
			await page.goto(`${pages.origin}${BASE}${pathOf(p)}`);
			const labels = pictogramLabels(p);
			const names = (words: readonly string[]) =>
				words.map((word) => labels?.[word] ?? word);
			const button = (name: string | RegExp) =>
				page.locator("main").getByRole("button", { name });

			// The first visit: the tutorial is open, and `Escape` leaves it.
			await tutorial(page).waitFor();
			await expectFocusInside(page, "the tutorial of the first visit");
			await page.keyboard.press("Escape");
			await untilTutorialCloses(page);
			await untilFocusOn(
				page.locator("main h1"),
				"after the first visit's tutorial",
			);
			await page.reload();
			await page.getByLabel("Tablero").locator("[data-word]").first().waitFor();
			await page.keyboard.press("Tab");
			await untilFocusOn(
				page.getByRole("button", { name: "Saltar al contenido" }),
				"at the first Tab",
			);
			await page.keyboard.press("Enter");
			await untilFocusOn(
				page.getByLabel("Tablero").locator("[data-word]").first(),
				"after skipping the bar",
			);
			await heardNow(page);

			const [yellow, green] = p.groups;
			const almost = names([...yellow.words.slice(0, 3), green.words[0]]);
			await pickByKeyboard(page, almost);
			await arrowTo(page, names(green.words)[1] as string);
			await page.keyboard.press("Space");
			await expectHeard(
				page,
				["Solo puedes elegir cuatro."],
				"at a fifth tile",
			);
			await arrowToButton(page, /^Enviar$/);
			await page.keyboard.press("Enter");
			await expectHeard(
				page,
				["¡Casi! Errores restantes: 3."],
				"after three of four",
			);
			await untilCount(
				enviarButton(page).and(page.locator(":not([aria-disabled])")),
				1,
				"`Enviar`, ready again,",
			);
			await untilFocusOn(enviarButton(page), "after a wrong guess");
			await page.keyboard.press("Enter");
			await expectHeard(page, ["Ya lo intentaste."], "after the same again");
			await arrowToButton(page, /^Deseleccionar todo$/);
			await page.keyboard.press("Enter");
			await until(
				page,
				() => !document.querySelector('main [aria-pressed="true"]'),
				"nothing to be selected",
			);
			await untilFocusOn(button("Deseleccionar todo"), "after it is pressed");
			await arrowToButton(page, /^Mezclar$/);
			await page.keyboard.press("Enter");
			await expectHeard(page, ["Tablero mezclado."], "after a shuffle");
			await untilFocusOn(button("Mezclar"), "after a shuffle");
			await arrowToButton(page, /^Pista/);
			for (const text of [
				clueText(yellow),
				pairText(p, yellow),
				categoryText(yellow),
			]) {
				await page.keyboard.press("Enter");
				await expectHeard(page, [text], "after a tip");
				await untilFocusOn(button(/^Pista,/), "after a tip");
				await sleep(GUARD_OVER_MS);
			}

			for (const [i, group] of p.groups.entries()) {
				await pickByKeyboard(page, names(group.words));
				await page.keyboard.press("Enter");
				if (i === 3) break;
				await expectHeard(
					page,
					[
						`Grupo resuelto: ${group.category}. ${names(group.words).join(", ")}.`,
					],
					"after a group",
				);
				await untilCount(
					page
						.getByLabel("Tablero")
						.locator("[data-word]:not([aria-disabled])"),
					12 - 4 * i,
					"the tiles left",
				);
				await untilFocusOn(enviarButton(page), "after a group");
			}

			// The end screen, by itself, with `Escape` and with its button.
			await untilFocusOn(endHeading(page), "when the end screen opens");
			await expectFocusInside(page, "the end screen");
			await page.keyboard.press("Escape");
			await untilCount(page.locator("dialog"), 0, "the end screen");
			await untilFocusOn(endButton(page), "after `Escape` on the end screen");
			await page.keyboard.press("Enter");
			await untilFocusOn(endHeading(page), "when it opens again");
			await page.getByRole("button", { name: "Ver tablero" }).focus();
			await page.keyboard.press("Enter");
			await untilFocusOn(endButton(page), "after `Ver tablero`");
			await page.keyboard.press("Enter");
			await untilFocusOn(endHeading(page), "when it opens once more");
			// Whoever is on another button right after it closes stays there.
			expect(
				await page.evaluate(async () => {
					const [help, close] = ["¿Cómo se juega?", "Ver tablero"].map((name) =>
						[...document.querySelectorAll("button")].find(
							(el) => el.textContent === name,
						),
					);
					close?.click();
					help?.focus();
					await new Promise((resolve) => setTimeout(resolve, 200));
					return document.activeElement === help;
				}),
				"a closed end screen should not take the focus back later",
			);
			await helpByKeyboard(page);
			await context.close();
		}),
	);
	console.log(
		"✔ a whole game with the keyboard alone, every dialog closed with `Escape`, the focus never lost and every result read out once (words, pictures, kids)",
	);
}

/** The buttons under the board, on several lines because the letters are large: the arrows lead to each of them and back, and nothing is cut off. */
async function largeLettersJourney(browser: Browser) {
	const { ordinary, words, pictures } = await openKidsSite();
	const sizes = [
		[320, 150],
		[360, 200],
	] as const;
	const boards = [ordinary.words, ordinary.pictures, words, pictures];
	const play = async (p: Puzzle, width: number, text: number) => {
		const where = `on #${p.id} at ${width}px with text at ${text}%`;
		const tips = { v: 1, order: p.words, guesses: [], tips: ["yellow"] };
		const { page, open } = await kidsPage(browser, ORDINARY_DAY, {
			width,
			saved: [
				[
					`conexiones:puzzle:${p.id}`,
					JSON.stringify({ ...tips, recorded: false }),
				],
			],
		});
		await open(pathOf(p));
		await untilCount(tipItems(page), 1, "the tip in sight");
		await page.evaluate((text) => {
			document.documentElement.style.fontSize = `${text}%`;
		}, text);
		const tiles = page.getByLabel("Tablero").locator("[data-word]");
		const button = (name: string) =>
			page.locator("main").getByRole("button", { name, exact: true });
		const press = async (key: string, to: Locator) => {
			await page.keyboard.press(key);
			await untilFocusOn(to, `after ${key} ${where}`);
			await settle(page);
			const [place, ring] = [
				await page.evaluate(ringPlace),
				await ringNow(page),
			];
			expect(
				ring === "ours" && place?.bed === true && place.whole,
				`the ring should be whole after ${key} ${where}, got ${ring} on ${JSON.stringify(place)}`,
			);
		};

		await press("ArrowDown", tiles.first());
		for (let i = 0; i < 4; i++) {
			if (i > 0) await press("ArrowRight", tiles.nth(i));
			await page.keyboard.press("Space");
		}
		for (const i of [7, 11, 15]) await press("ArrowDown", tiles.nth(i));
		await press("ArrowDown", enviarButton(page));
		const [deselect, submit] = [
			await boxOf(button("Deseleccionar todo")),
			await boxOf(enviarButton(page)),
		];
		expect(
			submit.y >= deselect.y + deselect.height + 8,
			`the test needs \`Enviar\` on a line of its own ${where}`,
		);
		await press("ArrowLeft", button("Deseleccionar todo"));
		await press("ArrowLeft", button("Mezclar"));
		await press("ArrowLeft", tipButton(page));
		await press("ArrowUp", tiles.nth(12));
		await press("ArrowDown", enviarButton(page));
		await press("ArrowUp", tiles.nth(15));
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
			`the page should not scroll sideways ${where}`,
		);
		await page.context().close();
	};
	await Promise.all(
		boards.map(async (p) => {
			for (const [width, text] of sizes) await play(p, width, text);
		}),
	);
	console.log(
		`✔ with large letters the arrows reach every button under the board, with its ring whole (${boards.length} boards, ${sizes.map((size) => size.join("px at ")).join("% and ")}%)`,
	);
}

/** A game with the arrows and no `Tab`, which in Safari skips every button, so in its engine too. They find the board from wherever the page or a click leaves the focus. */
async function arrowsJourney() {
	const { pages, ordinary } = await openKidsSite();
	const p = ordinary.words;
	const play = async (newVisitor: Browser["newContext"]) => {
		const context = await newVisitor({
			viewport: PHONE,
			reducedMotion: "reduce",
		});
		const page = watched(await context.newPage());
		await page.clock.setFixedTime(noonOf(ORDINARY_DAY - 1));
		const tiles = page.getByLabel("Tablero").first().locator("[data-word]");
		const button = (name: string) =>
			page.locator("main").getByRole("button", { name, exact: true });
		const expectRing = async (wanted: "ours" | "none", when: string) => {
			const ring = await ringNow(page);
			expect(
				ring === wanted,
				`the ring should be ${wanted} ${when}, got ${ring}`,
			);
		};
		const expectFirstTile = async (key: string, when: string) => {
			await page.keyboard.press(key);
			await untilFocusOn(tiles.first(), `at the first arrow ${when}`);
			await expectRing("ours", `on the first tile ${when}`);
		};

		await page.goto(`${pages.origin}${BASE}${pathOf(p)}`);
		await tutorial(page).waitFor();
		await expectRing("none", "in the first visit's tutorial, before any key");
		await page.keyboard.press("ArrowDown");
		expect(
			await page.evaluate(
				() => !document.activeElement?.closest("main [data-word]"),
			),
			"an arrow should not leave the tutorial",
		);
		await expectRing("ours", "in the tutorial, at the first key");
		await page.keyboard.press("Escape");
		await untilTutorialCloses(page);
		await expectRing("ours", "on the heading after `Escape`");
		await expectFirstTile("ArrowDown", "after the first visit's tutorial");

		await page.reload();
		await tiles.first().waitFor();
		await settle(page);
		await page.keyboard.press("Shift+ArrowDown");
		expect(
			await page.evaluate(() => document.activeElement === document.body),
			"an arrow with another key should be the browser's",
		);
		await expectFirstTile("ArrowRight", "on a fresh page");

		await tiles.nth(5).click();
		await untilFocusOn(tiles.nth(5), "after a click");
		await expectRing("none", "after a click");
		await page.keyboard.press("ArrowRight");
		await untilFocusOn(tiles.nth(6), "at an arrow after a click");
		await button("Deseleccionar todo").click();

		await helpButton(page).click();
		await tutorial(page).waitFor();
		await expectRing("none", "in the tutorial that a click opened");
		await page.keyboard.press("Escape");
		await untilTutorialCloses(page);
		await openRules(page);
		await page.keyboard.press("Escape");
		await untilTutorialCloses(page);
		await expectFirstTile("ArrowLeft", "after the rules, which speak of them");

		for (const [i, { words }] of p.groups.entries()) {
			// A click on a button leaves the focus nowhere in Safari.
			if (i === 1) await button("Mezclar").click();
			await pickByKeyboard(page, words);
			await page.keyboard.press("Enter");
			await untilCount(tiles, 12 - 4 * i, "the tiles left");
		}
		await untilFocusOn(endHeading(page), "when the end screen opens");
		await page.keyboard.press("Escape");
		await untilFocusOn(endButton(page), "after `Escape` on the end screen");
		await endButton(page).click();
		await untilFocusOn(endHeading(page), "when a click opens the end screen");
		await expectRing("none", "on the end screen that a click opened");
		await page.keyboard.press("Control+c");
		await expectRing("none", "on the end screen after a shortcut");
		await page.keyboard.press("Escape");
		await untilFocusOn(endButton(page), "after `Escape` once more");
		expect(
			await page.evaluate(() => {
				(document.activeElement as HTMLElement).blur();
				return document.body.dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "ArrowDown",
						bubbles: true,
						cancelable: true,
					}),
				);
			}),
			"after the game the arrows should scroll the page",
		);
		await context.close();
	};
	const safari = await openBrowser("webkit");
	await Promise.all([play(newVisitor), play(visitorsOf(safari))]);
	const version = safari.version();
	await safari.close();
	console.log(
		`✔ the arrows alone find the board and play a game, also in Safari's engine (WebKit ${version})`,
	);
}

/**
 * The results calendar by keyboard, in the archive and in the kids section, in
 * Chromium and in WebKit: one stop of `Tab`, the arrows from day to day, into
 * the month beside and up to the month changer, and a focus that is never lost.
 */
async function calendarKeysJourney() {
	const { pages, words, themed, locked, ordinary } = await openKidsSite();
	const today = dateOf(ORDINARY_DAY);
	const beside = (date: string, by: number) => dateOf(dayOf(date) + by);
	const play = async (newVisitor: Browser["newContext"]) => {
		const context = await newVisitor({
			viewport: { width: 320, height: 640 },
			reducedMotion: "reduce",
		});
		await context.addInitScript(recordHeard);
		const page = watched(await context.newPage());
		const press = async (...keys: string[]) => {
			for (const key of keys) await page.keyboard.press(key);
		};
		const day = (date: string) => page.locator(`[data-date="${date}"]`);
		const step = (name: "Mes anterior" | "Mes siguiente") =>
			page.getByRole("button", { name });
		const expectDay = async (date: string, when: string) => {
			await untilFocusOn(day(date), when);
			const ring = await ringNow(page);
			expect(ring === "ours", `${date} should have the ring ${when}: ${ring}`);
			const stops = await page.locator('[data-date][tabindex="0"]').count();
			expect(stops === 1, `the days should be one stop ${when}, got ${stops}`);
		};
		const visit = async (path: string, date: string) => {
			await page.goto("about:blank");
			await page.clock.setFixedTime(noonOf(dayOf(date)));
			await page.goto(`${pages.origin}${BASE}${path}`);
			await page.getByRole("grid").waitFor();
			await settle(page);
		};

		// The archive, after its last puzzle: this month, and a year of months with nothing behind it.
		await visit("/archivo", today);
		let tabs = 0;
		while (
			!(await page.evaluate(() => document.activeElement?.closest("td")))
		) {
			expect(++tabs < 20, "`Tab` should lead to the calendar");
			await press("Tab");
		}
		await expectDay(today, "where `Tab` enters");
		await press("Tab");
		expect(
			await page.evaluate(() => !document.activeElement?.closest("td")),
			"another `Tab` should leave the days",
		);
		await visit("/archivo", today);
		await press("ArrowDown");
		expect(
			await page.evaluate(() => document.activeElement === document.body),
			"with the focus nowhere, up and down should scroll the page",
		);
		await press("ArrowLeft");
		await expectDay(today, "at the first arrow");
		await press("ArrowLeft");
		await expectDay(beside(today, -1), "at `ArrowLeft`");
		await press("Shift+ArrowLeft", "ArrowRight");
		await expectDay(today, "at `ArrowRight`, and not with `Shift`");
		const column = new Date(today).getUTCDay();
		await press("End");
		await expectDay(beside(today, 6 - column), "at `End`");
		await press("Home");
		await expectDay(beside(today, -column), "at `Home`");

		// Into the month beside, and nowhere past the last one.
		const month = monthOf(today);
		const before = nextMonth(month, -1);
		const first = `${month}-01`;
		await heardNow(page);
		while (!(await day(first).evaluate((el) => el === document.activeElement)))
			await press("ArrowLeft");
		await press("ArrowLeft");
		await expectDay(beside(first, -1), "on the last day of the month before");
		await expectHeard(
			page,
			[monthName(before), /^No hay rompecabezas abiertos en /],
			"in another month",
		);
		await press("ArrowRight");
		await expectDay(first, "back over the edge");
		await press("PageUp");
		await expectDay(`${before}-01`, "at `PageUp`");
		await press("PageDown");
		await expectDay(first, "at `PageDown`");
		await press("PageDown", "PageDown");
		await expectDay(first, "at `PageDown` in the last month");
		const end = beside(`${nextMonth(month)}-01`, -1);
		for (let i = 0; i < 31; i++) await press("ArrowRight");
		await expectDay(end, "at the end of the last month");
		// Under the last week are the filters, and the way back up leads to the same day.
		await press("ArrowDown");
		await untilFocusOn(
			page.getByRole("button", { name: "Todos" }),
			"under the last week",
		);
		await press("ArrowUp");
		await expectDay(end, "back from the filters");
		// Faster than the months can show.
		await press("PageUp", "PageUp", "PageUp", "ArrowLeft", "ArrowRight");
		const third = nextMonth(nextMonth(before, -1), -1);
		await page.getByRole("grid", { name: monthName(third) }).waitFor();
		await until(
			page,
			(month) =>
				(document.activeElement as HTMLElement).dataset.date?.startsWith(month),
			"the focus to be three months back",
			third,
		);

		// The month changer: up from the first week, along it, and down again.
		await visit("/archivo", today);
		const topIn = (month: string, column: number) => {
			let date = `${month}-01`;
			while (new Date(date).getUTCDay() !== column) date = beside(date, 1);
			return date;
		};
		await press("ArrowLeft");
		for (let i = 0; i < 6; i++)
			if (await page.evaluate(() => document.activeElement?.closest("td")))
				await press("ArrowUp");
		await untilFocusOn(
			step("Mes anterior"),
			"over the first week, on the only button that leads somewhere",
		);
		await press("ArrowDown");
		await expectDay(topIn(month, column), "back from the month changer");
		await press("ArrowUp");
		await heardNow(page);
		await press("Enter");
		await page.getByRole("grid", { name: monthName(before) }).waitFor();
		await untilFocusOn(step("Mes anterior"), "after changing the month");
		await expectHeard(
			page,
			[monthName(before), /^No hay rompecabezas abiertos en /],
			"after changing the month",
		);
		await press("ArrowRight");
		await untilFocusOn(step("Mes siguiente"), "along the month changer");
		await press("ArrowRight", "ArrowDown");
		await until(
			page,
			(wanted) =>
				(document.activeElement as HTMLElement).dataset.date === wanted,
			"the focus to be on the first day of the same column",
			topIn(before, column),
		);
		// Up goes to the nearer one, which on the last month keeps the focus, does nothing more and says so.
		await press("Home");
		for (let i = 0; i < 2; i++) await press("ArrowRight");
		while (
			(await page.evaluate(() =>
				new Date(
					(document.activeElement as HTMLElement).dataset.date ?? "",
				).getUTCDay(),
			)) !== 6
		)
			await press("ArrowRight");
		for (let i = 0; i < 2; i++)
			if (await page.evaluate(() => document.activeElement?.closest("td")))
				await press("ArrowUp");
		await untilFocusOn(step("Mes siguiente"), "over a Saturday");
		await press("Space");
		await page.getByRole("grid", { name: monthName(month) }).waitFor();
		for (const key of ["Space", "Enter"]) {
			await untilFocusOn(
				page.getByRole("button", { name: "Mes siguiente", disabled: true }),
				`on the last month, before \`${key}\``,
			);
			const ring = await ringNow(page);
			expect(ring === "ours", `a button that is off should have it: ${ring}`);
			await press(key);
			await settle(page);
		}
		await page.getByRole("grid", { name: monthName(month) }).waitFor();
		await press("ArrowLeft");
		await untilFocusOn(step("Mes anterior"), "from a button that is off");
		await press("ArrowUp", "ArrowDown");
		await expectDay(topIn(month, 6), "down from the month changer");

		// A day opens, and the way back leads to it.
		await visit("/archivo", today);
		const played = ordinary.words.date;
		await press("ArrowLeft", "ArrowLeft");
		if (monthOf(played) === month) await expectDay(played, "before opening it");
		await press("Enter");
		await page.waitForURL(`**${pathOf(ordinary.words)}`);
		await tutorial(page).waitFor();
		await press("Escape");
		await page.goBack();
		await expectDay(played, "back from it");

		// The kids calendar, with one month: days that have not opened, and days without a puzzle.
		await visit("/ninos/dias", themed.date);
		await press("ArrowRight");
		await expectDay(themed.date, "at the first arrow in the kids section");
		await press("ArrowRight");
		await expectDay(locked.date, "on a locked day");
		const url = page.url();
		const says = async (date: string) =>
			`${await day(date).getAttribute("aria-label")}${(await day(date).getAttribute("aria-disabled")) ? " (off)" : ""}`;
		const empty = beside(locked.date, 1);
		const said = [themed.date, locked.date, empty].map(says);
		expect(
			(await Promise.all(said)).join(" | ") ===
				`${longDayName(themed.date)}, hoy. Tema: Navidad. Sin jugar | ${longDayName(locked.date)}. Cerrado hasta ese día (off) | ${longDayName(empty)}. Sin rompecabezas (off)`,
			`each day should say why it opens or not, got ${(await Promise.all(said)).join(" | ")}`,
		);
		await press("Enter", "ArrowRight");
		await expectDay(empty, "on a day without a puzzle");
		await press("Enter", "PageUp", "PageDown");
		await expectDay(empty, "with no other month");
		expect(page.url() === url, "a day with nothing to open should not open");
		await press("Home");
		for (let i = 0; i < 3; i++) await press("ArrowUp");
		expect(
			await page.evaluate(() => !!document.activeElement?.closest("td")),
			"with no other month, up should stay on the days",
		);
		for (let i = 0; i < 7; i++) await press("ArrowDown");
		expect(
			await page.evaluate(() => !!document.activeElement?.closest("td")),
			"with nothing under the calendar, down should stay on the days",
		);

		// With a mouse there is no ring, and the arrows go on from there.
		await day(locked.date).click({ force: true });
		await untilFocusOn(day(locked.date), "after a click");
		expect((await ringNow(page)) === "none", "a click should show no ring");
		await press("ArrowLeft");
		await expectDay(themed.date, "at an arrow after a click");

		// Around every day, at 320 px, the ring is whole.
		for (const colorScheme of ["light", "dark"] as const) {
			await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
			await day(words.date).focus();
			await press("Home");
			for (let date = "2026-12-01"; monthOf(date) === "2026-12"; ) {
				await expectDay(date, `in ${colorScheme}`);
				await settle(page);
				const place = await page.evaluate(ringPlace);
				expect(
					!!place?.bed && !!place.whole,
					`the ring of ${date} should be whole in ${colorScheme}`,
				);
				date = beside(date, 1);
				if (monthOf(date) === "2026-12") await press("ArrowRight");
			}
			if (page.context().browser() !== browser) continue;
			await day(themed.date).focus();
			await page.screenshot({
				path: join(EVIDENCE_DIR, `calendar-focus-${colorScheme}.png`),
			});
		}
		await context.close();
	};
	const safari = await openBrowser("webkit");
	await Promise.all([play(newVisitor), play(visitorsOf(safari))]);
	await safari.close();
	console.log(
		"✔ the arrows go around the calendar and its months, also in Safari's engine, and it is one stop of `Tab`",
	);
}

/** The archive by keyboard: from the calendar down through the filters into the list, which is one stop of `Tab`, and back. Whatever happens to the list meanwhile, the focus is not lost. */
async function archiveKeysJourney() {
	const upTo = (today: string) =>
		dates
			.filter((d) => monthOf(d) === monthOf(today) && d <= today)
			.reverse()
			.map((d) => puzzlesOn(playable, d));
	const today = dates.findLast((d) => upTo(d).length >= 3);
	if (!today) {
		console.log("· no month has three days of puzzles; not exercised");
		return;
	}
	const days = upTo(today);
	const all = days.flat();
	const [first, last] = [all[0] as Puzzle, all.at(-1) as Puzzle];
	const startOf = (day: number) => days[day]?.[0] as Puzzle;
	const { pages: invented, ordinary } = await openKidsSite();

	const play = async (newVisitor: Browser["newContext"]) => {
		const pages = await servePages(ROOT, 0);
		const context = await newVisitor({
			viewport: { width: 320, height: 640 },
			reducedMotion: "reduce",
		});
		await context.addInitScript(
			([seen, ...saved]) => {
				if (origin === "null") return;
				for (const [key, value] of [seen, ...saved] as [string, string][])
					if (!localStorage.getItem(key)) localStorage.setItem(key, value);
			},
			[["conexiones:tutorial", "true"], ...savedGame(first, "won")],
		);
		const page = watched(await context.newPage());
		const press = async (...keys: string[]) => {
			for (const key of keys) await page.keyboard.press(key);
		};
		const row = (p: Puzzle, on = page) =>
			archiveList(on).getByRole("link", {
				name: new RegExp(`#${p.id}(?!\\d)`),
			});
		const button = (name: string | RegExp) =>
			archiveList(page).getByRole("button", { name });
		const visit = async (path: string, at: Date, origin = pages.origin) => {
			await page.goto("about:blank");
			await page.clock.setFixedTime(at);
			await page.goto(`${origin}${BASE}${path}`);
			await page.getByRole("grid").waitFor();
			await settle(page);
		};
		const inList = () =>
			page.evaluate(() => !!document.activeElement?.closest("ol"));
		/** On a row, the one stop of the list, with the whole ring in sight and, on the first of a day, the day's title. */
		const expectRow = async (p: Puzzle, when: string) => {
			await untilFocusOn(row(p), when);
			await settle(page);
			const ring = await ringNow(page);
			// WebKit on Linux scrolls a moment later when the window has just changed its size.
			let place = await page.evaluate(ringPlace);
			for (let i = 0; i < 20 && !place?.whole; i++) {
				await sleep(50);
				place = await page.evaluate(ringPlace);
			}
			expect(
				ring === "ours" && place?.bed && place.whole,
				`#${p.id} should have the ring, all of it in sight, ${when}: ${ring}, ${JSON.stringify(place)}`,
			);
			const { stops, title } = await page.evaluate(() => {
				const el = document.activeElement as HTMLElement;
				const title = el.matches("li:first-child > *")
					? el.closest("ol")?.previousElementSibling
					: null;
				return {
					stops: document.querySelectorAll('section ol a[tabindex="0"]').length,
					title: title?.getBoundingClientRect().top,
				};
			});
			expect(stops === 1, `the list should be one stop ${when}, got ${stops}`);
			expect(
				title === undefined || title >= 0,
				`the title of the day should be in sight ${when}, got ${title}`,
			);
		};
		const expectButton = async (name: string | RegExp, when: string) => {
			await untilFocusOn(button(name), when);
			const ring = await ringNow(page);
			expect(ring === "ours", `${name} should have the ring ${when}: ${ring}`);
		};

		// `Tab` stops at the list once, on today's first puzzle.
		const noon = noonOf(dayOf(today));
		await visit("/archivo", noon);
		for (let i = 0; i < 25 && !(await inList()); i++) await press("Tab");
		await expectRow(first, "where `Tab` enters");
		await press("Tab");
		expect(!(await inList()), "another `Tab` should leave the list");

		// Down from the calendar, along the filters, and back up to the same day.
		await visit("/archivo", noon);
		await press("ArrowLeft");
		const dayNow = () =>
			page.evaluate(
				() => (document.activeElement as HTMLElement).dataset.date ?? "",
			);
		let left = await dayNow();
		for (let i = 0; i < 6 && (await dayNow()); i++) {
			left = await dayNow();
			await press("ArrowDown");
		}
		await expectButton("Todos", "under the calendar");
		await press("ArrowUp");
		expect(
			(await dayNow()) === left,
			`up from the filters should lead back to ${left}, got ${await dayNow()}`,
		);
		await press("ArrowDown");
		for (const filter of ARCHIVE_FILTERS) {
			await press("ArrowRight");
			await expectButton(chipFor(filter), "along the filters");
		}
		await press("ArrowRight");
		await expectButton("Pictogramas", "at the end of the row");
		for (const _ of ARCHIVE_FILTERS) await press("ArrowLeft");
		await expectButton("Todos", "back along the filters");
		await press("ArrowLeft");
		await expectButton("Aleatorio", "before the filters");
		await press("ArrowLeft");
		await expectButton("Aleatorio", "at the start of the row");
		await press("ArrowDown");

		// One by one through three days, then by days, and to both ends.
		for (const [i, p] of days.slice(0, 3).flat().entries()) {
			if (i > 0) await press("ArrowDown");
			await expectRow(p, `${i} times down`);
		}
		await press("End");
		await expectRow(last, "at `End`");
		await press("ArrowDown", "PageDown");
		await expectRow(last, "under the last puzzle");
		await press("Home");
		await expectRow(first, "at `Home`");
		await press("PageUp");
		await expectRow(first, "at `PageUp` on the first day");
		await press("ArrowUp");
		await expectButton("Todos", "over the first puzzle");
		await press("ArrowDown", "PageDown");
		await expectRow(startOf(1), "a day down");
		await press("PageDown");
		await expectRow(startOf(2), "two days down");
		await press("ArrowUp");
		await expectRow(days[1]?.at(-1) as Puzzle, "up over a day's title");
		await press("PageUp");
		await expectRow(first, "at `PageUp`");

		// `Tab` comes back to the last one, and so does the way back from its page. The arrows go on from there.
		await press("PageDown", "Shift+Tab");
		expect(!(await inList()), "`Shift+Tab` should leave the list");
		await press("Tab");
		await expectRow(startOf(1), "when `Tab` comes back");
		await press("Enter");
		await page.waitForURL(`**${pathOf(startOf(1))}`);
		await page.getByLabel("Tablero").waitFor();
		await page.goBack();
		await expectRow(startOf(1), "back from its page");
		await press("PageDown");
		await expectRow(startOf(2), "on from there");

		// The menu keeps the arrows for itself.
		await menuButton(page).focus();
		await press("Enter", "ArrowDown", "ArrowDown");
		expect(
			await menu(page).evaluate((el) => el.contains(document.activeElement)),
			"with the menu open the arrows should stay in it",
		);
		await press("Escape");
		await untilFocusOn(menuButton(page), "after the menu");

		// A tap shows no ring, and the arrows go on from it. A filter that comes back takes the row away.
		await button("Fácil").click();
		await page.waitForURL(/dificultad=facil/);
		await untilFocusOn(button("Fácil"), "after a tap");
		expect((await ringNow(page)) === "none", "a tap should show no ring");
		const easy = all.filter((p) => p.difficulty === "easy");
		const hidden = all.find((p) => p.difficulty !== "easy") as Puzzle;
		await page.goBack();
		await row(hidden).waitFor();
		await row(hidden).focus();
		await page.goForward();
		await row(hidden).waitFor({ state: "detached" });
		await untilFocusOn(
			row(easy[0] as Puzzle),
			"when a filter takes the focused puzzle away",
		);

		// A month without puzzles has nothing under the filters.
		const empty = lastDay + 40;
		await visit(`/archivo?mes=${monthOf(dateOf(empty))}`, noonOf(empty));
		await button("Todos").focus();
		await press("ArrowDown");
		await untilFocusOn(button("Todos"), "over an empty month");

		// Results that come late change nothing for whoever is in the list already.
		const files = /\/puzzles-[^/]*\.json$/;
		// Not from the browser's cache.
		await page.route(files, (route) => route.continue());
		pages.sticks = (file) => files.test(file);
		pages.network = "stuck";
		await visit("/archivo", noon);
		await row(first).getByText("Por cargar").waitFor();
		await row(first).focus();
		await press("ArrowDown", "ArrowUp");
		await expectRow(first, "before the results are here");
		pages.network = "up";
		await row(first).getByText("Resuelto").waitFor();
		await expectRow(first, "when they are");

		// And when they do not come, no row gets the focus under the message that says so.
		await page.route(files, (route) => route.abort());
		await visit("/archivo", noon);
		await page.getByRole("button", { name: "Reintentar" }).waitFor();
		await row(first).focus();
		await press("Home");
		for (const p of all.slice(0, 12)) {
			await expectRow(p, "without the results");
			await press("ArrowDown");
		}
		await press("End");
		await expectRow(last, "at the end, without the results");

		// On its side, and at 200 % either way, the message is in sight too, and thin enough for a row with its ring over it.
		const again = page.getByRole("button", { name: "Reintentar" });
		const upright = page.viewportSize() ?? PHONE;
		for (const [width, height] of [
			[844, 390],
			[320, 460],
			[422, 195],
			[195, 422],
		] as const) {
			await page.setViewportSize({ width, height });
			await press("Home");
			for (const [i, p] of all.slice(0, 6).entries()) {
				if (i > 0) await press("ArrowDown");
				const when = `over the message at ${width}x${height}`;
				await untilFocusOn(row(p), when);
				const look = () =>
					page.evaluate(() => {
						const boxOf = (el: Element | null) =>
							el?.getBoundingClientRect() ?? new DOMRect();
						const bar = boxOf(document.querySelector("[data-over-the-page]"));
						const row = boxOf(document.activeElement);
						return {
							bar: bar.bottom <= innerHeight ? bar.height / innerHeight : 1,
							room: Math.min(bar.top - row.bottom, row.top),
						};
					});
				let { bar, room } = await look();
				for (let i = 0; i < 20 && (bar === 1 || room < 5); i++) {
					await sleep(50);
					({ bar, room } = await look());
				}
				expect(
					bar > 0 && bar < 0.4 && room >= 5,
					`#${p.id} should be ${when}, which has ${Math.round(bar * 100)} % of the screen, with ${room}px for its ring`,
				);
			}
		}
		await page.setViewportSize(upright);
		await press("End");
		await expectRow(last, "upright again");

		// The message goes when another tab erases the progress. The focus was on its button, and goes back to the row that had it.
		const y = () => page.evaluate(() => scrollY);
		const before = await y();
		await again.focus();
		await settle(page);
		expect(
			Math.abs((await y()) - before) <= 1,
			`the focus on \`Reintentar\` should not scroll the page, went from ${before} to ${await y()}`,
		);
		const tab = watched(await context.newPage());
		await tab.clock.setFixedTime(noon);
		await tab.goto(`${pages.origin}${BASE}/archivo`);
		const question = await openErase(tab);
		await sleep(TIP_GUARD_MS);
		await question.getByRole("button", { name: "Borrar progreso" }).click();
		await page.bringToFront();
		await row(first).getByText("Sin jugar").waitFor();
		await untilCount(again, 0, "the message");
		await untilFocusOn(row(last), "when the progress is erased");
		await tab.close();
		await page.unroute(files);

		// Every row's ring, on invented puzzles.
		if (page.context().browser() === browser)
			for (const colorScheme of ["light", "dark"] as const) {
				await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
				await visit("/archivo", noonOf(ORDINARY_DAY), invented.origin);
				await row(ordinary.pictures).focus();
				await press("End", "Home");
				await expectRow(ordinary.pictures, `in ${colorScheme}`);
				await page.screenshot({
					path: join(EVIDENCE_DIR, `archive-focus-${colorScheme}.png`),
				});
			}
		await context.close();
		pages.close();
	};

	/** At midnight new puzzles come in at the top, and with a new month the old ones go. */
	const midnight = async (newVisitor: Browser["newContext"], at: number) => {
		const pages = await servePages(ROOT, 0);
		const context = await newVisitor({
			viewport: { width: 320, height: 640 },
			reducedMotion: "reduce",
		});
		const page = watched(await context.newPage());
		await page.clock.install({
			time: new Date(midnightOf(at + 1).getTime() - 5000),
		});
		await page.goto(`${pages.origin}${BASE}/archivo`);
		const row = (p: Puzzle | undefined) =>
			archiveList(page).getByRole("link", {
				name: new RegExp(`#${p?.id}(?!\\d)`),
			});
		const [held, opening] = [puzzlesFor(at)[0], puzzlesFor(at + 1)[0]];
		await row(held).focus();
		await page.keyboard.press("ArrowDown");
		await page.keyboard.press("ArrowUp");
		await untilFocusOn(row(held), "before midnight");
		await page.clock.runFor(10_000);
		await row(opening).waitFor();
		const same = monthOf(dateOf(at)) === monthOf(dateOf(at + 1));
		await untilFocusOn(
			row(same ? held : opening),
			`at midnight, in ${same ? "the same" : "a new"} month`,
		);
		await page.keyboard.press("Home");
		await untilFocusOn(row(opening), "on what has opened");
		await context.close();
		pages.close();
	};
	const nights = [dayOf(dates[0] as string), monthEnd()].filter(
		(day) => day !== undefined && dates.includes(dateOf(day + 1)),
	) as number[];

	const safari = await openBrowser("webkit");
	await Promise.all(
		[newVisitor, visitorsOf(safari)].flatMap((visitor) => [
			play(visitor),
			...nights.map((day) => midnight(visitor, day)),
		]),
	);
	await safari.close();
	console.log(
		"✔ the arrows go from the calendar through the filters into the archive's list and back, also in Safari's engine, and the list is one stop of `Tab`",
	);
}

/** The last mistake by keyboard: the focus waits on `Enviar` until the end screen takes it. And a guess sent as a screen reader does, with the focus on a tile that goes away. */
async function keyboardLossJourney(browser: Browser) {
	const { pages, ordinary } = await openKidsSite();
	const p = ordinary.words;
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	await context.addInitScript(recordHeard);
	const page = watched(await context.newPage());
	await page.clock.install({ time: noonOf(ORDINARY_DAY - 1) });
	await page.goto(`${pages.origin}${BASE}${pathOf(p)}`);
	const board = page.getByLabel("Tablero");
	await board.locator("[data-word]").first().focus();
	const [yellow, green, blue, purple] = p.groups;
	await pickByKeyboard(page, green.words);
	await arrowTo(page, green.words[3] as string);
	const place = await board
		.locator("[data-word]")
		.evaluateAll((all) => all.indexOf(document.activeElement as HTMLElement));
	await enviarButton(page).evaluate((el: HTMLElement) => el.click());
	await untilCount(board.locator("[data-word]"), 12, "the tiles left");
	await untilFocusOn(
		board.locator("[data-word]").nth(Math.min(place, 11)),
		"after its tile became part of a group",
	);
	await heardNow(page);

	for (const [i, words] of [
		[...yellow.words.slice(0, 3), blue.words[0]],
		[...yellow.words.slice(0, 3), blue.words[1]],
		[...yellow.words.slice(0, 2), ...blue.words.slice(0, 2)],
		[...yellow.words.slice(0, 2), ...purple.words.slice(0, 2)],
	].entries()) {
		if (i > 0) {
			await arrowToButton(page, /^Deseleccionar todo$/);
			await page.keyboard.press("Enter");
		}
		await pickByKeyboard(page, words as string[]);
		await page.keyboard.press("Enter");
		await expectHeard(
			page,
			[
				i === 3
					? /^Fin de la partida/
					: `${i < 2 ? "¡Casi!" : "No es un grupo."} Errores restantes: ${3 - i}.`,
			],
			`after mistake ${i + 1}`,
		);
		await page.clock.runFor(1000);
	}
	await page.clock.runFor(3 * MOTION.revealGap);
	await expectRevealed(page, p);
	await untilFocusOn(enviarButton(page), "after a loss");
	await page.keyboard.press("Tab");
	await untilFocusOn(endButton(page), "one Tab after a loss");
	await page.clock.runFor(LOSS_END_SCREEN_MS);
	await untilFocusOn(endHeading(page), "when the end screen opens by itself");
	expect((await heardNow(page)).length === 0, "nothing more should be said");
	await page.keyboard.press("Escape");
	await untilFocusOn(endButton(page), "after `Escape`");
	await context.close();
	console.log(
		"✔ a loss leaves the focus in its place until the end screen opens; a tile that goes away passes it to the next",
	);
}

/** From page to page: the focus goes to what opened, comes back to the link that led there, and stays on what is pressed again and again. */
async function keyboardPagesJourney(browser: Browser) {
	const { words, themed, ordinary } = await openKidsSite();
	const press = async (locator: Locator) => {
		await locator.focus();
		await page.keyboard.press("Enter");
	};
	const { page, open } = await kidsPage(browser, ORDINARY_DAY);
	const heading = page.locator("main h1");
	const nav = page.getByRole("navigation", { name: "Principal" });
	await open("/archivo");
	const row = archiveList(page).getByRole("link", {
		name: new RegExp(`#${ordinary.words.id}`),
	});
	await press(row);
	await page.getByLabel("Tablero").waitFor();
	await untilFocusOn(heading, "on a page opened from the archive");
	await page.goBack();
	await untilFocusOn(row, "back in the archive");
	const earlier = page.getByRole("button", { name: "Mes anterior" });
	await earlier.focus();
	for (
		let i = 0;
		i < 40 && (await earlier.getAttribute("aria-disabled")) === null;
		i++
	) {
		await page.keyboard.press("Enter");
		await settle(page);
	}
	await untilFocusOn(earlier, "on the first month");
	await press(nav.getByRole("link", { name: "Hoy" }));
	await page.getByLabel("Tablero").waitFor();
	await untilFocusOn(
		nav.getByRole("link", { name: "Hoy" }),
		"after a link of the top bar",
	);
	const title = await page.title();
	await page
		.getByRole("status")
		.getByText(title, { exact: true })
		.waitFor({ state: "attached" });
	await page.context().close();

	const kids = await kidsPage(browser, dayOf(KIDS_TODAY));
	await kids.open("/ninos/dias");
	const day = calendarDay(kids.page, words.date).getByRole("link");
	await day.focus();
	await kids.page.keyboard.press("Enter");
	await kidsHeading(kids.page, words).waitFor();
	await untilFocusOn(
		kids.page.locator("main h1"),
		"on a day opened from the calendar",
	);
	await kids.page.goBack();
	await untilFocusOn(day, "back on the calendar");
	await kids.open("/ninos");
	await kidsHeading(kids.page, themed, true).waitFor();
	await kids.page.context().close();
	console.log(
		"✔ from page to page the focus goes to what opened, and back to the link that led there",
	);
}

/** The menu without a mouse, also in Safari's engine: the arrows are its own while it is open, the focus comes back to its button, and every item has the ring. */
async function keyboardMenuJourney() {
	const { pages, ordinary } = await openKidsSite();
	const play = async (newVisitor: Browser["newContext"]) => {
		const context = await newVisitor({
			viewport: PHONE,
			reducedMotion: "reduce",
		});
		await context.addInitScript(() => {
			if (origin !== "null")
				localStorage.setItem("conexiones:tutorial", "true");
		});
		const page = watched(await context.newPage());
		await page.clock.setFixedTime(noonOf(ORDINARY_DAY - 1));
		await page.goto(`${pages.origin}${BASE}${pathOf(ordinary.words)}`);
		await page.getByLabel("Tablero").locator("[data-word]").first().waitFor();
		await settle(page);
		const items = menu(page).locator('[role^="menuitem"]');
		const button = menuButton(page);
		const expectRing = async (when: string) => {
			const ring = await ringNow(page);
			expect(ring === "ours", `the ring should be ours ${when}, got ${ring}`);
		};

		for (const key of ["Enter", "Space"]) {
			await button.focus();
			await page.keyboard.press(key);
			await untilFocusOn(items.first(), `when ${key} opens the menu`);
			expect(
				(await button.getAttribute("aria-expanded")) === "true" &&
					(await button.getAttribute("aria-haspopup")) === "menu",
				"the button should say that its menu is open",
			);
			await page.keyboard.press("Escape");
			await untilCount(menu(page), 0, "the menu");
			await untilFocusOn(button, "after `Escape`");
			await expectRing("on the menu's button");
		}
		await page.keyboard.press("Enter");
		for (const [key, at] of [
			["ArrowDown", 1],
			["ArrowDown", 2],
			["ArrowUp", 1],
			["Home", 0],
			["ArrowUp", 5],
			["ArrowDown", 0],
			["End", 5],
			["ArrowLeft", 5],
		] as const) {
			await page.keyboard.press(key);
			await untilFocusOn(items.nth(at), `after ${key} in the menu`);
			await expectRing(`after ${key} in the menu`);
		}
		for (const key of ["Home", "ArrowDown", "ArrowDown", "Enter"])
			await page.keyboard.press(key);
		await lookItem(page, "Oscuro")
			.and(page.getByRole("menuitemradio", { checked: true }))
			.waitFor();
		await untilFocusOn(lookItem(page, "Oscuro"), "after it is chosen");
		await expectRing("in dark mode");
		// A click leaves the arrows where it was.
		await lookItem(page, "Claro").click();
		await untilFocusOn(lookItem(page, "Claro"), "after a click");
		await page.keyboard.press("End");
		await page.keyboard.press("Enter");
		const question = page.getByRole("alertdialog");
		await untilFocusOn(
			question.getByRole("button", { name: "Cancelar" }),
			"when the question opens",
		);
		await expectRing("on `Cancelar`");
		await page.keyboard.press("ArrowDown");
		await untilFocusOn(
			question.getByRole("button", { name: "Cancelar" }),
			"after an arrow, which is not the board's here",
		);
		await page.keyboard.press("Escape");
		await untilFocusOn(button, "after the question");
		const large = await page.addStyleTag({ content: "html{font-size:200%}" });
		await page.keyboard.press("Enter");
		await untilFocusOn(items.first(), "when the menu opens in large letters");
		await page.keyboard.press("End");
		await page.keyboard.press("Enter");
		await question.waitFor();
		expect(
			await question.evaluate((el) => el.scrollHeight > el.clientHeight),
			"the test needs a question that does not fit",
		);
		await expectAtTop(page, "in large letters");
		await page.keyboard.press("Escape");
		await untilFocusOn(button, "after the question in large letters");
		await large.evaluate((el) => (el as HTMLElement).remove());

		// `Tab` leaves the menu for what comes after its button.
		await page.keyboard.press("Enter");
		await untilFocusOn(items.first(), "when the menu opens again");
		await page.keyboard.press("Shift+Tab");
		await untilCount(menu(page), 0, "the menu, after `Tab`,");
		// And the first arrow finds the board, as after the rules.
		await button.click();
		await untilFocusOn(items.first(), "when a click opens the menu");
		await page.keyboard.press("Escape");
		await untilFocusOn(button, "after the menu closes");
		await page.keyboard.press("ArrowDown");
		await untilFocusOn(
			page.getByLabel("Tablero").locator("[data-word]").first(),
			"at the first arrow after the menu",
		);

		// The page about privacy opens as one from the top bar does: the focus stays there.
		await button.focus();
		for (const key of ["Enter", "End", "ArrowUp", "Space"])
			await page.keyboard.press(key);
		await page.getByRole("heading", { name: "Privacidad" }).waitFor();
		await untilCount(menu(page), 0, "the menu, on the page about privacy,");
		await untilFocusOn(button, "on the page about privacy");
		await expectRing("on the page about privacy");
		await context.close();
	};
	const safari = await openBrowser("webkit");
	await Promise.all([play(newVisitor), play(visitorsOf(safari))]);
	const version = safari.version();
	await safari.close();
	console.log(
		`✔ the menu works with the keyboard alone, and the board keeps still under it, also in Safari's engine (WebKit ${version})`,
	);
}

interface Screen {
	name: string;
	path: string;
	day: number;
	saved?: [string, string][];
	/** The puzzles of its month do not arrive. */
	lost?: boolean;
	/** What breaks on it, see `breakAt`. */
	broken?: string;
	/** What to do on it first. */
	first?: (page: Page) => Promise<unknown>;
}

/** The main screens, on invented boards. */
async function mainScreens(): Promise<Screen[]> {
	const { words, pictures, themed, locked, ordinary } = await openKidsSite();
	const today = dayOf(KIDS_TODAY);
	const game = (p: Puzzle, day: number) => ({ path: pathOf(p), day });
	const won = (p: Puzzle) => savedGame(p, "won");
	const inDialog = (page: Page) => page.getByRole("dialog").waitFor();
	return [
		{
			name: "words, with tips",
			...game(ordinary.words, ORDINARY_DAY),
			first: async (page) => {
				for (let i = 0; i < 2; i++) {
					await tipButton(page).click();
					await untilCount(tipItems(page), i + 1, "the tips");
					await page.clock.runFor(TIP_GUARD_MS);
				}
				await page.locator("main [data-word]").first().click();
			},
		},
		{ name: "pictures", ...game(ordinary.pictures, ORDINARY_DAY) },
		{ name: "the home page", path: "/", day: ORDINARY_DAY },
		{
			name: "a win",
			...game(ordinary.words, ORDINARY_DAY),
			saved: won(ordinary.words),
			first: inDialog,
		},
		{
			name: "a loss, with pictures",
			...game(ordinary.pictures, ORDINARY_DAY),
			saved: savedGame(ordinary.pictures, "lost"),
			first: inDialog,
		},
		{
			name: "a finished board",
			...game(ordinary.words, ORDINARY_DAY),
			saved: savedGame(ordinary.words, "lost"),
			first: async (page) => {
				await inDialog(page);
				await page.keyboard.press("Escape");
				await endButton(page).waitFor();
			},
		},
		{
			name: "the tutorial",
			...game(ordinary.words, ORDINARY_DAY),
			first: (page) => helpButton(page).click(),
		},
		{
			name: "the rules",
			...game(ordinary.words, ORDINARY_DAY),
			first: openRules,
		},
		{
			name: "the archive",
			path: "/archivo",
			day: ORDINARY_DAY,
			saved: won(ordinary.words),
			first: (page) => archiveList(page).getByRole("link").first().waitFor(),
		},
		{
			name: "the menu",
			...game(ordinary.words, ORDINARY_DAY),
			first: openMenu,
		},
		{
			name: "the question before the progress is erased",
			...game(ordinary.pictures, ORDINARY_DAY),
			first: openErase,
		},
		{
			name: "the page about privacy",
			path: "/privacidad",
			day: ORDINARY_DAY,
			first: (page) => countSwitch(page).waitFor(),
		},
		{ name: "a locked puzzle", ...game(ordinary.words, today) },
		{ name: "an unknown puzzle", path: "/rompecabezas/99999", day: today },
		{ name: "the kids section", ...game(themed, today), path: "/ninos" },
		{
			name: "the kids end screen",
			...game(words, today),
			saved: won(words),
			first: inDialog,
		},
		{
			name: "the kids calendar",
			path: "/ninos/dias",
			day: today,
			saved: [...won(words), ...savedGame(pictures, "lost")],
			first: (page) => page.getByRole("grid").waitFor(),
		},
		{ name: "a locked kids puzzle", ...game(locked, today) },
		{
			name: "a puzzle that does not load",
			...game(ordinary.words, ORDINARY_DAY),
			lost: true,
			first: (page) => page.getByText(LOST_TITLE).waitFor(),
		},
		{
			name: "results that do not load",
			path: "/archivo",
			day: ORDINARY_DAY,
			saved: won(ordinary.words),
			lost: true,
			first: (page) =>
				page.getByRole("button", { name: "Reintentar" }).waitFor(),
		},
		{
			name: "the menu of the kids section",
			...game(pictures, today),
			first: openMenu,
		},
		{
			name: "a page that broke",
			...game(ordinary.words, ORDINARY_DAY),
			saved: savedGame(ordinary.words, "playing"),
			broken: "Tablero",
		},
		{
			name: "a kids page that broke twice",
			...game(themed, today),
			broken: "Tablero",
			first: async (page) => {
				await page.getByRole("button", { name: "Volver a cargar" }).click();
				await page.getByRole("heading", { name: "Volvió a fallar" }).waitFor();
			},
		},
		{
			name: "the notice that something broke",
			...game(ordinary.words, ORDINARY_DAY),
			broken: "Reglas",
			first: async (page) => {
				await helpButton(page).click();
				await troubleNotice(page).waitFor();
			},
		},
		{
			name: "the archive without its calendar",
			path: "/archivo",
			day: ORDINARY_DAY,
			broken: "Mes anterior",
			first: (page) => archiveList(page).getByRole("link").first().waitFor(),
		},
		{
			name: "a board that a newer version saved",
			...game(ordinary.words, ORDINARY_DAY),
			saved: [[`conexiones:puzzle:${ordinary.words.id}`, '{"v":2}']],
			first: (page) => page.getByText(/^Hay una versión más nueva/).waitFor(),
		},
	];
}

/** Opens every main screen on a small phone in light and on a computer in dark, a few at a time. */
async function onMainScreens(
	browser: Browser,
	look: (page: Page, where: string) => Promise<void>,
): Promise<number> {
	const { pages } = await openKidsSite();
	const screens = await mainScreens();
	const queue = screens.flatMap((screen) => [
		{ ...screen, width: 320, height: 568, dark: false },
		{ ...screen, width: 1280, height: 800, dark: true },
	]);
	const total = queue.length;
	const visitAll = async () => {
		for (let at = queue.shift(); at; at = queue.shift()) {
			const { width, height, dark } = at;
			const context = await browser.newContext({
				viewport: { width, height },
				reducedMotion: "reduce",
				colorScheme: dark ? "dark" : "light",
			});
			await context.addInitScript((entries) => {
				for (const [key, value] of entries) localStorage.setItem(key, value);
			}, at.saved ?? []);
			const page = watched(await context.newPage());
			await page.clock.install({ time: noonOf(at.day) });
			if (at.lost)
				await page.route(/\/puzzles-[^/]*\.json$/, (route) => route.abort());
			if (at.broken) await breakAt(page, [at.broken]);
			await page.goto(`${pages.origin}${BASE}${at.path}`);
			await page.locator("main :is(h1, p)").first().waitFor();
			await at.first?.(page);
			await page.evaluate(() => document.fonts.ready);
			await settle(page);
			// A button that has just come on is still changing color.
			await finishAnimations(page);
			await look(page, `${at.name}, ${width}px, ${dark ? "dark" : "light"}`);
			await context.close();
		}
	};
	await Promise.all([visitAll(), visitAll(), visitAll(), visitAll()]);
	return total;
}

/** On the page: what has the focus, whether its ring has a bed in the page's color, and whether all of it is in sight. Null when nothing has the focus. */
function ringPlace() {
	const el = document.activeElement as HTMLElement;
	if (el === document.body) return null;
	const { boxShadow, outlineOffset, outlineWidth } = getComputedStyle(el);
	const { left, right, top, bottom } = el.getBoundingClientRect();
	const out =
		Number.parseFloat(outlineOffset) + Number.parseFloat(outlineWidth);
	const over = document.elementFromPoint(
		(left + right) / 2,
		(top + bottom) / 2,
	);
	const name = el.getAttribute("aria-label") ?? el.textContent;
	return {
		id: `${[...document.querySelectorAll("*")].indexOf(el)} ${name}`,
		// Not on a dialog and the round buttons, which have the ring inside, nor on the open link to the kids section, which has a line of its own.
		bed:
			boxShadow.includes(`0px 0px 0px ${out + 1}px`) ||
			el.matches(
				'dialog, [role="switch"], [aria-haspopup="menu"], .active[href$="/ninos"]',
			),
		whole:
			left - out >= 0 &&
			right + out <= innerWidth &&
			top - out >= 0 &&
			bottom + out <= innerHeight &&
			(el.contains(over) || over?.contains(el)),
	};
}

/** Every stop of `Tab` has the ring around it, whole and with nothing over what it marks. A tap never shows it. */
async function focusRingJourney(browser: Browser) {
	const problems: string[] = [];
	let stops = 0;
	const total = await onMainScreens(browser, async (page, where) => {
		const seen = new Set<string>();
		for (let i = 0; i < 80; i++) {
			await page.keyboard.press("Tab");
			// It scrolls into view when the page is next drawn.
			await settle(page);
			const stop = await page.evaluate(ringPlace);
			if (!stop) continue;
			if (seen.has(stop.id)) break;
			seen.add(stop.id);
			const ring = await ringNow(page);
			if (ring !== "ours") problems.push(`${where}: ${stop.id} has ${ring}`);
			if (!stop.bed)
				problems.push(`${where}: the ring of ${stop.id} has no bed`);
			if (!stop.whole) problems.push(`${where}: ${stop.id} is out of sight`);
		}
		stops += seen.size;
		if (seen.size === 0) problems.push(`${where}: Tab leads nowhere`);
	});
	expect(
		problems.length === 0,
		`every stop of the keyboard should be marked and in sight, got:\n  ${problems.join("\n  ")}`,
	);

	const { ordinary } = await openKidsSite();
	const { page, open } = await kidsPage(browser, ORDINARY_DAY);
	const expectNoRing = async (when: string) =>
		expect(
			(await ringNow(page)) === "none",
			`a player with a mouse should see no ring ${when}`,
		);
	await open(pathOf(ordinary.words));
	await page.locator("main [data-word]").first().click();
	await expectNoRing("on a tile");
	await page.getByRole("button", { name: "Deseleccionar todo" }).click();
	await solveAll(page, ordinary.words);
	await untilFocusOn(endHeading(page), "when the end screen opens");
	await expectNoRing("on the end screen");
	await page.getByRole("button", { name: "Ver tablero" }).click();
	await untilFocusOn(endButton(page), "after `Ver tablero`");
	await expectNoRing("after the end screen");
	// With the system's own colors, also the tiles that keep ours.
	await page.emulateMedia({ forcedColors: "active" });
	await open(pathOf(ordinary.pictures));
	await page.locator("main [data-word]").first().focus();
	await page.keyboard.press("Space");
	const forced = await ringNow(page, "Highlight");
	expect(
		forced === "ours",
		`in forced colors the ring should be the system's, got ${forced}`,
	);
	await page.context().close();
	console.log(
		`✔ every stop of the keyboard has its ring, whole and in sight (${stops} on ${total} screens), and a mouse never shows it`,
	);
}

/** Where the scrollbar takes up room, the page behind a dialog does not move sideways when it comes and goes. */
async function scrollbarJourney() {
	const { pages, ordinary } = await openKidsSite();
	const p = ordinary.words;
	// Playwright hides the scrollbars of a headless browser, and macOS lays them over the page.
	const desktop = await openBrowser("chromium", {
		ignoreDefaultArgs: ["--hide-scrollbars"],
		args: ["--disable-features=OverlayScrollbar"],
	});
	const context = await visitorsOf(desktop)({
		viewport: { width: 1000, height: 500 },
		reducedMotion: "reduce",
	});
	const page = watched(await context.newPage());
	await page.clock.setFixedTime(noonOf(ORDINARY_DAY - 1));
	const place = () =>
		page.locator("main h1").evaluate((el) => el.getBoundingClientRect().x);
	await page.goto(`${pages.origin}${BASE}${pathOf(p)}`);
	await tutorial(page).waitFor();
	const behindTutorial = await place();
	await page.keyboard.press("Escape");
	await untilTutorialCloses(page);
	const bar = await page.evaluate(
		() => innerWidth - document.documentElement.clientWidth,
	);
	expect(bar > 0, "the test needs a scrollbar that takes up room");
	const open = await place();
	await solveAll(page, p);
	await untilFocusOn(endHeading(page), "when the end screen opens");
	const behindEnd = await place();
	expect(
		behindTutorial === open && behindEnd === open,
		`the page should stay in its place behind a dialog, got ${behindTutorial} and ${behindEnd} instead of ${open}`,
	);
	await desktop.close();
	console.log(
		`✔ the page stays in its place behind a dialog, with a scrollbar ${bar}px wide`,
	);
}

/** An automatic scan of the main screens against WCAG 2.2 AA. It finds what a machine can; the journeys above cover some of the rest. */
async function axeJourney(browser: Browser) {
	const problems = new Set<string>();
	const total = await onMainScreens(browser, async (page, where) => {
		await page.evaluate(axe.source);
		const violations = await page.evaluate(async () => {
			const { violations } = await (
				window as unknown as { axe: typeof axe }
			).axe.run(document, {
				resultTypes: ["violations"],
				// Experimental, and so off by default, but level A.
				rules: { "label-content-name-mismatch": { enabled: true } },
			});
			return violations.flatMap(({ id, help, nodes }) =>
				nodes.map(({ target }) => `${id} (${help}): ${target.join(" ")}`),
			);
		});
		for (const violation of violations) problems.add(`${where}: ${violation}`);
	});
	expect(
		problems.size === 0,
		`axe should find nothing, got:\n  ${[...problems].join("\n  ")}`,
	);
	console.log(
		`✔ axe ${axe.version} finds nothing against WCAG 2.2 AA (${total} screens, light and dark)`,
	);
}
