import { join } from "node:path";
import type { Browser, Locator, Page } from "playwright";
import {
	LOSS_END_SCREEN_MS,
	TIP_GUARD_MS,
} from "../../src/components/motion.ts";
import type { Puzzle } from "../../src/data/schema.ts";
import { monthOf } from "../../src/game/calendar.ts";
import { dateOf } from "../../src/game/daily.ts";
import { BASE, servePages } from "../pages-server.ts";
import {
	boxOf,
	EVIDENCE_DIR,
	expect,
	PHONE,
	settle,
	sleep,
	untilCount,
	watched,
} from "./shared/basics.ts";
import { archiveList, calendarDay } from "./shared/calendar-and-archive.ts";
import {
	expectHeard,
	heardNow,
	recordHeard,
	ringNow,
	untilFocusOn,
} from "./shared/focus.ts";
import {
	endButton,
	FOR_EVER,
	GUARD_OVER_MS,
	lose,
	mistakeDots,
	solveAll,
	solveGroup,
	takeTip,
	tipItems,
	winUntilConfetti,
} from "./shared/game.ts";
import {
	countSwitch,
	expectAtTop,
	expectSwitch,
	lookItem,
	menu,
	menuButton,
	openErase,
	openMenu,
	openRules,
	tutorial,
} from "./shared/menu-and-tutorial.ts";
import {
	kidsPuzzles,
	lastDay,
	noonOf,
	pathOf,
	playable,
	puzzle,
	savedGame,
} from "./shared/puzzles.ts";
import {
	kidsIcon,
	kidsPage,
	ORDINARY_DAY,
	openKidsSite,
} from "./shared/sites.ts";
import {
	LOST_TITLE,
	phoneOn,
	saves,
	untilOffline,
	visitorOn,
} from "./shared/visitors.ts";

/** What `pnpm smoke menu` runs, in this order. */
export const JOURNEYS = [
	menuJourney,
	privacyJourney,
	appearanceFirstPaintJourney,
	appearanceJourney,
	eraseJourney,
	eraseResultsJourney,
	eraseTwiceJourney,
	menuOverEndJourney,
	menuLayoutJourney,
];

/** What every menu holds, before anything is changed. */
const SETTINGS = [
	"menuitemcheckbox Sonido al ganar true",
	"menuitemradio Claro false",
	"menuitemradio Oscuro false",
	"menuitemradio Sistema true",
];
/** How the page looks in each mode. */
const LIGHT: Look = {
	page: "250, 250, 249",
	scheme: "light",
	bar: "#fafaf9",
};
const DARK: Look = { page: "28, 25, 23", scheme: "dark", bar: "#1c1917" };
/** A saved choice, on a light and on a dark device. */
const CHOICES = [
	{ chosen: "light", dark: false, look: LIGHT },
	{ chosen: "light", dark: true, look: LIGHT },
	{ chosen: "dark", dark: false, look: DARK },
	{ chosen: "dark", dark: true, look: DARK },
	{ chosen: "system", dark: false, look: LIGHT },
	{ chosen: "system", dark: true, look: DARK },
] as const;

/** What the open menu holds, in order: each item with its role and state. */
function menuItems(page: Page): Promise<string[]> {
	return menu(page)
		.locator('[role^="menuitem"]')
		.evaluateAll((all) =>
			all.map((el) => {
				const checked = el.getAttribute("aria-checked");
				return `${el.role} ${el.textContent}${checked ? ` ${checked}` : ""}`;
			}),
		);
}

/** The menu on every page of both sections: what it holds, that every item has an icon in one color, and what closes it. */
async function menuJourney(browser: Browser) {
	const { ordinary, themed } = await openKidsSite();
	const { page, open } = await kidsPage(browser, ORDINARY_DAY);
	const pages: [path: string, kids: boolean][] = [
		["/", false],
		[pathOf(ordinary.words), false],
		["/archivo", false],
		["/privacidad", false],
		["/nada", false],
		["/ninos", true],
		[pathOf(themed), true],
		["/ninos/dias", true],
	];
	for (const [path, kids] of pages) {
		await open(path);
		await openMenu(page);
		const items = await menuItems(page);
		const expected = [
			...SETTINGS,
			...(kids ? [] : ["menuitem Privacidad", "menuitem Borrar progreso"]),
		];
		expect(
			items.join() === expected.join(),
			`the menu of ${path} should hold [${expected.join(", ")}], got [${items.join(", ")}]`,
		);
		const plain = await menu(page)
			.locator('[role^="menuitem"]')
			.evaluateAll((all) =>
				all
					.filter((el) => {
						const { color } = getComputedStyle(el);
						const icon = el.querySelector(":scope > svg:first-child");
						return (
							!icon ||
							[icon, ...icon.querySelectorAll("*")].some((part) => {
								const { stroke, fill } = getComputedStyle(part);
								return stroke !== color || !["none", color].includes(fill);
							})
						);
					})
					.map((el) => el.textContent),
			);
		expect(
			plain.length === 0,
			`every item should have an icon in its own color, not so ${plain.join(", ")}`,
		);
	}

	// A tap outside only closes it, on a tile too, and so does one on its button.
	await open(pathOf(ordinary.words));
	const tile = await boxOf(page.locator("main [data-word]").nth(8));
	const { x, y, width, height } = await boxOf(menuButton(page));
	for (const [what, at] of [
		["a tile", [tile.x + 5, tile.y + 5]],
		["its button", [x + width / 2, y + height / 2]],
	] as const) {
		await openMenu(page);
		await page.mouse.click(...at);
		await untilCount(menu(page), 0, `the menu, after a tap on ${what},`);
		await untilFocusOn(menuButton(page), `after a tap on ${what}`);
		expect(
			(await ringNow(page)) === "none",
			"a tap should not leave a ring on the menu's button",
		);
	}
	await untilCount(
		page.locator('main [aria-pressed="true"]'),
		0,
		"the selection",
	);

	// The browser's own way back takes the page away from under it.
	const nav = page.getByRole("navigation", { name: "Principal" });
	await kidsIcon(page).click();
	await nav.getByRole("link", { name: "Días" }).waitFor();
	await openMenu(page);
	await page.goBack();
	await nav.getByRole("link", { name: "Archivo" }).waitFor();
	await untilCount(menu(page), 0, "the menu, back on the page before,");
	await page.context().close();
	console.log(
		`✔ the menu is on every page (${pages.length}), with an icon for every item, and only the ordinary game's leads to the page about privacy and can erase the progress`,
	);
}

/** The colors of the page and of the browser's own parts. */
interface Look {
	page: string;
	/** Scrollbars and form controls. */
	scheme: string;
	bar: string | undefined;
}
/** Init script: checks how the page looks each time that the browser is about to draw it. `window.seen` gets every change, and `lookNow` has the last one. */
function recordFrames() {
	const seen: string[] = [];
	let last = "";
	Object.assign(window, { seen, lookNow: () => last });
	// In numbers, because the styles have it in another color space.
	const canvas = new OffscreenCanvas(1, 1).getContext("2d", {
		willReadFrequently: true,
	}) as OffscreenCanvasRenderingContext2D;
	const rgb = (color: string) => {
		canvas.fillStyle = color;
		canvas.fillRect(0, 0, 1, 1);
		return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)].join(", ");
	};
	const look = () => {
		if (document.body) {
			const now = JSON.stringify({
				page: rgb(getComputedStyle(document.body).backgroundColor),
				scheme: getComputedStyle(document.documentElement).colorScheme,
				bar: document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
					?.content,
			});
			if (now !== last) seen.push(now);
			last = now;
		}
		requestAnimationFrame(look);
	};
	requestAnimationFrame(look);
}

/** The page has this look now, and since it loaded or since the last time it has changed to no other. */
async function expectLook(page: Page, look: Look, when: string) {
	const { seen, now } = await page.evaluate(async () => {
		await new Promise((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(resolve)),
		);
		const { seen, lookNow } = window as unknown as {
			seen: string[];
			lookNow: () => string;
		};
		return { seen: seen.splice(0), now: lookNow() };
	});
	const wanted = JSON.stringify(look);
	expect(
		[...seen, now].every((each) => each === wanted),
		`the page should be ${look.scheme} ${when}, and never anything else, got ${[...seen, now].join(" then ")}`,
	);
}

/** The page about privacy: from the menu and by its address, with the keyboard, and whole on any phone and with large letters. */
async function privacyJourney(browser: Browser) {
	const { pages } = await openKidsSite();
	const { page, open } = await kidsPage(browser, ORDINARY_DAY);
	await page.context().addInitScript(recordHeard);
	const heading = page.getByRole("heading", { name: "Privacidad", level: 1 });
	const item = menu(page).getByRole("menuitem", { name: "Privacidad" });

	await open("/");
	await page.getByLabel("Tablero").waitFor();
	await openMenu(page);
	await heardNow(page);
	await item.click();
	await heading.waitFor();
	await expectHeard(page, ["Conexiones · Privacidad"], "on the way there");
	await untilFocusOn(menuButton(page), "on the page about privacy");
	// There already, it closes the menu like anywhere else.
	await openMenu(page);
	await item.click();
	await untilCount(menu(page), 0, "the menu");
	await open("/");
	await openMenu(page);
	await item.click();
	await heading.waitFor();
	await page.goBack();
	await page.getByLabel("Tablero").waitFor();
	await openRules(page);
	expect(
		(await tutorial(page)
			.getByText(/estadísticas|Contar/i)
			.count()) === 0,
		"the rules should leave this to the page about privacy",
	);

	// A page of its own on the server, readable before any script is there.
	const response = await page.request.get(`${pages.origin}${BASE}/privacidad/`);
	expect(
		response.status() === 200 &&
			(await response.text()).includes("Lo que se cuenta"),
		"the page about privacy should be built",
	);
	await open("/privacidad");
	await countSwitch(page).waitFor();
	const stops: string[] = [];
	for (let i = 0; i < 20 && stops.at(-1) !== "Contar este dispositivo"; i++) {
		await page.keyboard.press("Tab");
		stops.push(
			await page.evaluate(() => document.activeElement?.textContent ?? ""),
		);
	}
	expect(
		stops.slice(-3).join() ===
			"GoatCounter,su política de privacidad,Contar este dispositivo",
		`Tab should go through the links to the switch, got [${stops}]`,
	);
	await page.keyboard.press("Space");
	await expectSwitch(page, false, "after a key");
	// Held down, it is one press.
	await page.keyboard.down("Enter");
	await page.keyboard.down("Enter");
	await page.keyboard.up("Enter");
	await expectSwitch(page, true, "after `Enter`, held down");
	await page.context().close();

	const shots: string[] = [];
	for (const [width, height, text] of [
		[320, 568, 100],
		[PHONE.width, PHONE.height, 100],
		[280, 653, 100],
		[667, 375, 100],
		[280, 653, 200],
		[320, 568, 200],
		[PHONE.width, PHONE.height, 200],
	] as const)
		for (const dark of [false, true]) {
			const context = await browser.newContext({
				viewport: { width, height },
				deviceScaleFactor: 2,
				reducedMotion: "reduce",
				colorScheme: dark ? "dark" : "light",
			});
			const page = watched(await context.newPage());
			await page.goto(`${pages.origin}${BASE}/privacidad`);
			await countSwitch(page).waitFor();
			await page.addStyleTag({ content: `html{font-size:${text}%}` });
			const cut = await page.evaluate(() =>
				[...document.querySelectorAll("header *, main *")]
					.filter((el) => {
						const { left, right } = el.getBoundingClientRect();
						const box = el.closest("button")?.getBoundingClientRect();
						return (
							left < (box?.left ?? 0) || right > (box?.right ?? innerWidth)
						);
					})
					.map((el) => el.textContent || el.tagName),
			);
			expect(
				cut.length === 0,
				`the page about privacy should fit ${width}x${height} with text at ${text}%, not so [${cut}]`,
			);
			if (text === 100 && width < height && width !== 280) {
				const shot = `privacy-${width}${dark ? "-dark" : ""}.png`;
				await page.screenshot({
					path: join(EVIDENCE_DIR, shot),
					fullPage: true,
				});
				shots.push(shot);
			}
			await context.close();
		}
	console.log(
		`✔ the page about privacy opens from the menu and by its address, and fits from 280px up (${shots.length} screenshots, ${EVIDENCE_DIR}/privacy-*.png)`,
	);
}

/** No page ever shows the wrong colors: neither while its scripts are still on their way nor when they arrive. */
async function appearanceFirstPaintJourney(browser: Browser) {
	const { pages: shared, ordinary, themed } = await openKidsSite();
	const paths = [
		"/",
		pathOf(ordinary.words),
		"/archivo/",
		"/privacidad/",
		"/nada",
		"/ninos/",
		pathOf(themed),
	];
	await Promise.all(
		CHOICES.map(async ({ chosen, dark, look }) => {
			const pages = await servePages(shared.site, 0);
			pages.sticks = (file) => file.endsWith(".js");
			const context = await browser.newContext({
				viewport: PHONE,
				colorScheme: dark ? "dark" : "light",
			});
			await context.addInitScript(recordFrames);
			await context.addInitScript(
				(chosen) =>
					localStorage.setItem("conexiones:appearance", `"${chosen}"`),
				chosen,
			);
			const page = watched(await context.newPage());
			await page.clock.setSystemTime(noonOf(ORDINARY_DAY));
			for (const path of paths) {
				const where = `on ${path}, chosen ${chosen} on a ${dark ? "dark" : "light"} device`;
				pages.network = "stuck";
				await page.goto(`${pages.origin}${BASE}${path}`, {
					waitUntil: "commit",
				});
				await page.getByRole("banner").waitFor();
				await expectLook(page, look, `without any script ${where}`);
				pages.network = "up";
				await openMenu(page);
				await expectLook(page, look, `when the scripts arrive ${where}`);
				expect(
					(await page.locator('meta[name="theme-color"]').count()) === 1,
					`the browser's bar should have one color ${where}`,
				);
				await page.keyboard.press("Escape");
			}
			await context.close();
			pages.close();
		}),
	);
	console.log(
		`✔ no page flashes the wrong colors (${paths.length} pages, each choice on a light and a dark device, before and after its scripts)`,
	);
}

/** The player chooses, on a light device that turns dark and back: here, in the other section, in another tab, after a reload and without a network. */
async function appearanceJourney(browser: Browser) {
	const { pages: shared, ordinary } = await openKidsSite();
	const { pages, context, open } = await phoneOn(browser, shared.site);
	await context.addInitScript(recordFrames);
	await context.clock.setSystemTime(noonOf(ORDINARY_DAY));
	const page = watched(await open(pathOf(ordinary.words)));
	const tab = watched(await open("/ninos"));
	await tab.getByLabel("Tablero").waitFor();
	await untilOffline(page);
	const device = (colorScheme: "light" | "dark") =>
		Promise.all([page, tab].map((p) => p.emulateMedia({ colorScheme })));
	const expectBoth = async (look: Look, when: string) => {
		await tab.bringToFront();
		await expectLook(tab, look, `${when}, in the other tab`);
		await page.bringToFront();
		await expectLook(page, look, when);
	};
	const choose = async (name: string) => {
		await openMenu(page);
		await lookItem(page, name).click();
		await lookItem(page, name)
			.and(page.getByRole("menuitemradio", { checked: true }))
			.waitFor();
		expect(
			(await menu(page)
				.getByRole("menuitemradio", { checked: true })
				.count()) === 1,
			"only one of the three should be chosen",
		);
		await page.keyboard.press("Escape");
	};

	await expectBoth(LIGHT, "at first");
	await device("dark");
	await expectBoth(DARK, "when the device turns dark");
	await choose("Claro");
	await expectBoth(LIGHT, "after `Claro` on a dark device");
	await device("light");
	await choose("Oscuro");
	await expectBoth(DARK, "after `Oscuro` on a light device");
	await page.reload();
	await page.getByLabel("Tablero").waitFor();
	await expectLook(page, DARK, "after a reload");
	pages.network = "down";
	await page.goto(`${pages.origin}${BASE}/archivo`);
	await page.getByRole("grid").waitFor();
	await expectLook(page, DARK, "without a network");
	await kidsIcon(page).click();
	await page.getByLabel("Tablero").waitFor();
	await expectLook(page, DARK, "in the other section");
	await choose("Sistema");
	await expectBoth(LIGHT, "after `Sistema` on a light device");
	await device("dark");
	await expectBoth(DARK, "when the device turns dark once more");

	// What a mode changes besides the page: the ring, and the text on it.
	for (const [name, ring] of [
		["Claro", "var(--color-sky-700)"],
		["Oscuro", "var(--color-fuchsia-300)"],
	] as const) {
		await choose(name);
		await untilFocusOn(menuButton(page), "after the menu closes");
		const now = await ringNow(page, ring);
		expect(now === "ours", `the ring in ${name} should be ${ring}, got ${now}`);
	}
	await context.close();
	pages.close();
	console.log(
		"✔ `Claro`, `Oscuro` and `Sistema` change the page at once, in both sections and every tab, are kept, and `Sistema` follows the device",
	);
}

/** Everything played goes, in both sections, and nothing brings it back: no other tab, not even one that has not heard of it, no reload and no launch without a network. */
async function eraseJourney(browser: Browser) {
	const {
		pages: shared,
		ordinary,
		words: kids,
		pictures,
	} = await openKidsSite();
	const { pages, context, open } = await phoneOn(browser, shared.site);
	await context.clock.setSystemTime(noonOf(ORDINARY_DAY));
	await context.addInitScript(recordHeard);
	const p = ordinary.words;
	const [yellow, green] = p.groups;
	const tiles = (on: Page) => on.getByLabel("Tablero").locator("[data-word]");
	const settings = {
		"conexiones:appearance": '"dark"',
		"conexiones:sound": "false",
		// GoatCounter's own key for a device that is left out.
		skipgc: "t",
	};

	const setUp = await open("/nada");
	await setUp.evaluate(
		(entries) => {
			for (const [key, value] of entries) localStorage.setItem(key, value);
		},
		[
			...Object.entries(settings),
			...savedGame(ordinary.pictures, "lost"),
			...savedGame(kids, "won"),
			[
				"conexiones:stats",
				JSON.stringify({
					v: 1,
					played: 9,
					won: 8,
					currentStreak: 4,
					maxStreak: 6,
					lastWonDay: ORDINARY_DAY - 1,
				}),
			],
		] as [string, string][],
	);
	// In WebKit, a tab opened after one that closed before the worker was there may never know of it, and a page that it opens again offline has no scripts.
	await untilOffline(setUp);
	await setUp.close();

	const page = watched(await open(pathOf(p)));
	await untilOffline(page);
	await solveGroup(page, p, yellow);
	await untilCount(tiles(page), 12, "the tiles left");
	await takeTip(page);
	await untilCount(tipItems(page), 1, "the tips");
	const inKids = watched(await open(pathOf(pictures)));
	await solveGroup(inKids, pictures, pictures.groups[0]);
	await untilCount(tiles(inKids), 12, "the tiles left in the kids section");
	const calendar = watched(await open("/ninos/dias"));
	const kidsDay = (result: string) =>
		calendarDay(calendar, kids.date).getByRole("link", {
			name: new RegExp(result),
		});
	await kidsDay("Resuelto").waitFor();
	/** As a tab that the phone has put to sleep: the browser tells it nothing. */
	const asleep = await context.newPage();
	await asleep.addInitScript(() => {
		for (const type of ["storage", "visibilitychange", "pageshow"])
			window.addEventListener(
				type,
				(event) => {
					if (!("awake" in window)) event.stopImmediatePropagation();
				},
				true,
			);
	});
	await asleep.goto(`${pages.origin}${BASE}${pathOf(p)}`);
	await untilCount(tiles(asleep), 12, "the tiles left in the sleeping tab");

	// Changing one's mind, in each of the ways, changes nothing.
	await page.bringToFront();
	const before = JSON.stringify(await saves(page));
	for (const leave of [
		(question: Locator) =>
			question.getByRole("button", { name: "Cancelar" }).click(),
		() => page.keyboard.press("Enter"),
		() => page.keyboard.press("Escape"),
	]) {
		const question = await openErase(page);
		await untilFocusOn(
			question.getByRole("button", { name: "Cancelar" }),
			"when the question opens",
		);
		await leave(question);
		await untilCount(question, 0, "the question");
		await untilFocusOn(menuButton(page), "after the question closes");
	}
	expect(
		JSON.stringify(await saves(page)) === before &&
			(await tiles(page).count()) === 12,
		"cancelling should change nothing",
	);

	const question = await openErase(page);
	for (const text of [
		/partidas, terminadas o a medias/,
		/pistas usadas/,
		/resultados del calendario y del archivo/,
		/estadísticas y la racha/,
		/sección para niños/,
		/lo que elegiste en «Privacidad» se quedan/,
		/No se puede deshacer/,
	])
		await question.getByText(text).waitFor();
	await heardNow(page);
	await sleep(GUARD_OVER_MS);
	await question.getByRole("button", { name: "Borrar progreso" }).click();
	await expectHeard(page, ["Progreso borrado"], "after the progress is erased");
	await untilFocusOn(menuButton(page), "after the progress is erased");
	await untilCount(tiles(page), 16, "the open board, new again,");
	await untilCount(tipItems(page), 0, "the tips");
	await mistakeDots(page, 4).waitFor();
	expect(
		(await tutorial(page).count()) === 0,
		"the tutorial should not come back",
	);
	await untilCount(page.getByText("Progreso borrado"), 0, "the notice");

	/** Only the settings, and games without a guess: opening a puzzle saves it. */
	const expectErased = async (when: string) => {
		const now = await saves(page);
		const played = Object.entries(now).filter(
			([key, value]) =>
				key === "conexiones:stats" ||
				(key.startsWith("conexiones:puzzle:") &&
					(JSON.parse(value).guesses.length > 0 ||
						JSON.parse(value).tips.length > 0)),
		);
		expect(
			played.length === 0,
			`nothing played should be saved ${when}, got ${played.map(([key]) => key).join(", ")}`,
		);
		for (const [key, value] of Object.entries({
			...settings,
			"conexiones:tutorial": "true",
			"conexiones:tutorial:kids": "true",
		}))
			expect(now[key] === value, `${key} should stay ${when}`);
	};
	await expectErased("after it is erased");

	// The tabs that were open start again too, and playing on in the one that sleeps saves nothing.
	await untilCount(tiles(inKids), 16, "the kids board in another tab");
	await kidsDay("Sin jugar").waitFor();
	expect(
		(await tiles(asleep).count()) === 12,
		"the test needs a tab that has heard nothing",
	);
	await solveGroup(asleep, p, green);
	await untilCount(tiles(asleep), 8, "the tiles left in the sleeping tab");
	await expectErased("after a move in a tab that had not heard of it");
	await asleep.evaluate(() => {
		Object.assign(window, { awake: true });
		document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
	});
	await untilCount(tiles(asleep), 16, "the board of the tab that wakes up");
	await asleep.close();

	// And it is a game like any other from there.
	await solveGroup(inKids, pictures, pictures.groups[0]);
	await untilCount(tiles(inKids), 12, "the tiles left after a new guess");
	await inKids.reload();
	await untilCount(tiles(inKids), 12, "the new game after a reload");

	pages.network = "down";
	await page.reload();
	await untilCount(tiles(page), 16, "the board without a network");
	await page.goto(`${pages.origin}${BASE}/archivo`);
	await archiveList(page).getByRole("link").first().waitFor();
	await untilCount(
		archiveList(page).getByRole("link", { name: /Resuelto|Fallido|En curso/ }),
		0,
		"the archive's played puzzles",
	);
	await page.goto(`${pages.origin}${BASE}${pathOf(p)}`);
	await solveAll(page, p);
	const end = page.getByRole("dialog");
	// The puzzle is of another day, so it starts no streak.
	for (const [label, count] of [
		["Jugados", "1"],
		["Ganados", "1"],
		["Racha", "0"],
		["Mejor racha", "0"],
	] as const)
		await end
			.locator("dl > div", { has: page.getByText(label, { exact: true }) })
			.getByText(count, { exact: true })
			.waitFor();
	await context.close();
	pages.close();
	console.log(
		"✔ `Borrar progreso` asks first, deletes both sections' games and the stats, keeps the settings and the tutorials, and no tab, reload or launch without a network brings anything back",
	);
}

/** Erased from the archive, a month has no results left in its calendar and its list, nor in the kids calendar of another tab. Not even one whose puzzles are on their way, or did not come: without anything played there is nothing to wait for. */
async function eraseResultsJourney(browser: Browser) {
	const month = monthOf(dateOf(lastDay));
	const [ordinary, child] = [playable, kidsPuzzles].map((all) =>
		all.find((p) => monthOf(p.date) === month),
	) as [Puzzle, Puzzle];
	const sorry = "No pudimos cargar los resultados de este mes";
	const visit = async (months: "here" | "coming" | "lost") => {
		const { pages, page, open, close } = await visitorOn(
			browser,
			noonOf(lastDay),
			{
				saved: [...savedGame(ordinary, "won"), ...savedGame(child, "lost")],
				runs: true,
			},
		);
		const files = /\/(puzzles|kids)-[^/]*\.json$/;
		const kids = watched(await page.context().newPage());
		if (months === "lost")
			for (const tab of [page, kids])
				await tab.route(files, (route) => route.abort());
		if (months === "coming") {
			pages.sticks = (file) => files.test(file);
			pages.network = "stuck";
		}
		await kids.goto(`${pages.origin}${BASE}/ninos/dias`);
		await page.bringToFront();
		await open("/archivo");
		const row = archiveList(page).getByRole("link", {
			name: new RegExp(`#${ordinary.id}(?!\\d)`),
		});
		const shown: [Locator, string, string][] = [
			[
				calendarDay(page, ordinary.date).getByRole("link"),
				"Resuelto",
				"Sin jugar",
			],
			[row, "Resuelto", "Sin jugar"],
			[
				calendarDay(kids, child.date).getByRole("link"),
				"No salió",
				"Sin jugar",
			],
		];
		/** What is read out for each: its name or, in the list, its text. */
		const expectAll = async (which: (names: string[]) => string) => {
			for (const [link, played, none] of shown) {
				const text = which([played, none]);
				await link
					.and(link.page().getByRole("link", { name: new RegExp(text, "i") }))
					.waitFor();
			}
		};
		await expectAll(([played]) =>
			months === "here" ? (played as string) : "Por cargar",
		);
		if (months === "lost")
			for (const tab of [page, kids]) await tab.getByText(sorry).waitFor();

		const question = await openErase(page);
		await sleep(GUARD_OVER_MS);
		await question.getByRole("button", { name: "Borrar progreso" }).click();
		await expectAll(([, none]) => none as string);
		await untilFocusOn(menuButton(page), `after it is erased, ${months}`);
		for (const tab of [page, kids]) {
			await untilCount(tab.getByText(sorry), 0, "the message");
			for (const old of [/por cargar/i, /resuelto/i, /no salió/i, /fallido/i])
				await untilCount(
					tab.locator("main").getByRole("link", { name: old }),
					0,
					`the links that say ${old}, with the month ${months},`,
				);
		}

		// The puzzles that arrive late bring no result back, and open as new.
		pages.network = "up";
		for (const tab of [page, kids]) await tab.unroute(files);
		await sleep(300);
		await expectAll(([, none]) => none as string);
		for (const [link] of shown.slice(1)) {
			await link.click();
			const tab = link.page();
			await untilCount(
				tab.getByLabel("Tablero").getByRole("button"),
				16,
				"the board, new again,",
			);
			await mistakeDots(tab, 4).waitFor();
		}
		await close();
	};
	await Promise.all((["here", "coming", "lost"] as const).map(visit));

	// The same on the page of a puzzle that is not there: it says so until its month comes, and then it is a new game.
	const { page, open, close } = await visitorOn(browser, noonOf(lastDay), {
		saved: savedGame(ordinary, "playing"),
		runs: true,
	});
	const files = /\/puzzles-[^/]*\.json$/;
	await page.route(files, (route) => route.abort());
	await open(pathOf(ordinary));
	const lost = page.getByRole("heading", { name: LOST_TITLE });
	await lost.waitFor();
	const question = await openErase(page);
	await sleep(GUARD_OVER_MS);
	await question.getByRole("button", { name: "Borrar progreso" }).click();
	await untilFocusOn(menuButton(page), "after it is erased without a board");
	await lost.waitFor();
	await page.unroute(files);
	await page.getByRole("button", { name: "Reintentar" }).click();
	await untilCount(
		page.getByLabel("Tablero").getByRole("button"),
		16,
		"the board that came after the progress was erased",
	);
	await mistakeDots(page, 4).waitFor();
	await close();
	console.log(
		"✔ erasing in the archive leaves no result in it nor in `Días`, also while the month's puzzles are coming or when they are lost",
	);
}

/** Two quick taps on `Borrar progreso` only ask, also where the button of the question opens under the finger, and so do two quick keys. */
async function eraseTwiceJourney(browser: Browser) {
	const { pages, ordinary } = await openKidsSite();
	const p = ordinary.words;
	for (const [width, height, text] of [
		[740, 360, 100],
		[844, 390, 100],
		[780, 345, 100],
		[667, 375, 100],
		[PHONE.width, PHONE.height, 200],
	] as const) {
		const context = await browser.newContext({
			viewport: { width, height },
			hasTouch: true,
			reducedMotion: "reduce",
		});
		const page = watched(await context.newPage());
		await page.clock.install({ time: noonOf(ORDINARY_DAY) });
		await page.goto(`${pages.origin}${BASE}${pathOf(p)}`);
		await solveGroup(page, p, p.groups[0]);
		await page.addStyleTag({ content: `html{font-size:${text}%}` });
		const tiles = page.getByLabel("Tablero").locator("[data-word]");
		await untilCount(tiles, 12, "the tiles left");
		await page.clock.pauseAt(noonOf(ORDINARY_DAY).getTime() + 3_600_000);
		const question = page.getByRole("alertdialog");
		const confirm = question.getByRole("button", { name: "Borrar progreso" });
		const cancel = question.getByRole("button", { name: "Cancelar" });
		const expectKept = async (when: string) => {
			await settle(page);
			expect(
				!("conexiones:resets" in (await saves(page))) &&
					(await tiles.count()) === 12,
				`nothing should be erased by ${when} at ${width}x${height} with text at ${text}%`,
			);
		};

		// Where a player taps the menu.
		await page.evaluate(() => scrollTo(0, 0));
		for (const [gap, frozen] of [
			[90, false],
			[300, false],
			[TIP_GUARD_MS - 1, false],
			// The page did nothing meanwhile: its clock says that the second tap is late, and it is not.
			[2 * TIP_GUARD_MS, true],
		] as const) {
			const wait = frozen ? "fastForward" : "runFor";
			const apart = `${gap} ms${frozen ? " of a frozen page" : ""}`;
			const item = (await openMenu(page)).getByRole("menuitem", {
				name: "Borrar progreso",
			});
			await item.scrollIntoViewIfNeeded();
			const box = await boxOf(item);
			const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
			await page.touchscreen.tap(...at);
			await question.waitFor();
			await page.clock[wait](gap);
			await page.touchscreen.tap(...at);
			await expectKept(`two taps ${apart} apart`);
			// Where the button is depends on the font: this one hits it for sure.
			if ((await question.count()) === 1) {
				await confirm.tap();
				await expectKept(`a tap on it after ${apart}`);
				await page.keyboard.press("Escape");
			}
			await untilCount(question, 0, "the question");
		}

		await openMenu(page);
		await page.keyboard.press("End");
		await page.keyboard.press("Enter");
		await question.waitFor();
		await page.clock.runFor(100);
		await untilFocusOn(cancel, "when the question opens");
		await confirm.focus();
		await page.keyboard.press("Enter");
		await page.keyboard.press("Space");
		await expectKept("the keyboard at once");
		await untilFocusOn(confirm, "after a key that came too soon");
		await page.clock.runFor(TIP_GUARD_MS - 100);
		await page.keyboard.press("Enter");
		await untilCount(question, 0, "the question");
		await untilCount(tiles, 16, "the board, new again,");
		await context.close();
	}
	console.log(
		"✔ a double tap or a second key on `Borrar progreso` erases nothing, also on a phone held sideways",
	);
}

/** The end screen does not open over the menu or its question: a loss gives the player the whole wait again, a win shows it when they close. */
async function menuOverEndJourney(browser: Browser) {
	const end = (page: Page) => page.locator("#end-title");
	for (const [name, open, shown] of [
		["menu", openMenu, menu],
		["question", openErase, (page: Page) => page.getByRole("alertdialog")],
	] as const) {
		const expectWaits = async (page: Page, ms: number, when: string) => {
			await settle(page);
			await page.clock.runFor(ms);
			await settle(page);
			expect(
				(await end(page).count()) === 0,
				`the end screen should not open ${when} (${name})`,
			);
		};
		const { page, reveal, close } = await lose(browser, puzzle);
		await reveal();
		await page.clock.runFor(LOSS_END_SCREEN_MS / 2);
		await open(page);
		await expectWaits(page, FOR_EVER, "over what is open after a loss");
		expect((await shown(page).count()) === 1, `the ${name} should stay open`);
		await page.keyboard.press("Escape");
		await untilCount(shown(page), 0, `the ${name}, after \`Escape\`,`);
		await untilFocusOn(menuButton(page), "after `Escape`");
		await expectWaits(page, LOSS_END_SCREEN_MS - 1, "before the wait is over");
		await page.clock.runFor(1);
		await untilFocusOn(end(page), "when the wait is over");
		await close();

		const won = await winUntilConfetti(browser);
		await open(won);
		await expectWaits(won, 5000, "over what is open after a win");
		await won.keyboard.press("Escape");
		await untilCount(shown(won), 0, `the ${name}, after \`Escape\`,`);
		await untilFocusOn(end(won), "after a win, once it closes");
		await won.keyboard.press("Escape");
		await untilFocusOn(endButton(won), "after the end screen closes");
		await won.context().close();
	}
	console.log(
		"✔ the end screen waits for the menu and its question to close, after a loss and after a win",
	);
}

/** Everything wrong with how what is open over the page fits the screen: a part of it cut off, hard to tap, or a page that it makes wider than `pageWidth`. */
function overlayProblems(overlay: Element, pageWidth: number): string[] {
	const found: string[] = [];
	if (document.documentElement.scrollWidth > pageWidth)
		found.push("it makes the page wider");
	const inside = (el: Element) => {
		const { left, right, top, bottom } = el.getBoundingClientRect();
		return (
			left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight
		);
	};
	// What does not fit in it scrolls.
	if (!inside(overlay)) found.push("it leaves the screen");
	for (const el of overlay.querySelectorAll<HTMLElement>("button, p, li, h2")) {
		const name = el.textContent;
		if (el.scrollWidth > el.clientWidth) found.push(`${name} is cut off`);
		el.scrollIntoView({ block: "nearest" });
		const { top, bottom, height } = el.getBoundingClientRect();
		if (top < 0 || bottom > innerHeight) found.push(`${name} is out of reach`);
		if (el.matches("button") && height < 40)
			found.push(`${name} is hard to tap`);
	}
	return found;
}

/** The menu and its question fit from 280 px up, with large letters and on a phone's side, in light and dark. */
async function menuLayoutJourney(browser: Browser) {
	const { pages, ordinary } = await openKidsSite();
	const shots: string[] = [];
	for (const [width, height, text] of [
		[320, 568, 100],
		[PHONE.width, PHONE.height, 100],
		[280, 653, 100],
		[280, 653, 200],
		[320, 568, 130],
		[320, 568, 200],
		[PHONE.width, PHONE.height, 200],
		[667, 375, 100],
		[568, 320, 100],
	] as const)
		for (const dark of [false, true]) {
			const context = await browser.newContext({
				viewport: { width, height },
				deviceScaleFactor: 2,
				reducedMotion: "reduce",
				colorScheme: dark ? "dark" : "light",
			});
			const page = watched(await context.newPage());
			await page.clock.setFixedTime(noonOf(ORDINARY_DAY));
			await page.goto(`${pages.origin}${BASE}${pathOf(ordinary.words)}`);
			await page.getByLabel("Tablero").waitFor();
			await page.addStyleTag({ content: `html{font-size:${text}%}` });
			// With large letters the board's own buttons can be wider than the phone.
			const pageWidth = await page.evaluate(
				() => document.documentElement.scrollWidth,
			);
			for (const [name, overlay] of [
				["menu", await openMenu(page)],
				["erase", undefined],
			] as const) {
				const shown = overlay ?? (await openErase(page));
				if (!overlay) await expectAtTop(page, `at ${width}x${height}`);
				if (text === 100 && width < height && width !== 280) {
					const shot = `${name}-${width}${dark ? "-dark" : ""}.png`;
					await page.screenshot({ path: join(EVIDENCE_DIR, shot) });
					shots.push(shot);
				}
				const problems = await shown.evaluate(overlayProblems, pageWidth);
				expect(
					problems.length === 0,
					`the ${name} should fit ${width}x${height} with text at ${text}%, got ${problems.join("; ")}`,
				);
			}
			await context.close();
		}
	console.log(
		`✔ the menu and its question fit from 280px up (${shots.length} screenshots, ${EVIDENCE_DIR}/{menu,erase}-*.png)`,
	);
}
