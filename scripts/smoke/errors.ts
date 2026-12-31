// Errors, and saves that cannot be read (docs/adr/0027 and 0028).

import { join } from "node:path";
import type { Browser, Page } from "playwright";
import { TIP_GUARD_MS } from "../../src/components/motion.ts";
import type { Puzzle } from "../../src/data/schema.ts";
import { dayOf } from "../../src/game/daily.ts";
import { LIVE_GAMES, LIVE_REST } from "../../src/game/liveSaves.ts";
import { BASE } from "../pages-server.ts";
import { openBrowser } from "../silent-browser.ts";
import {
	EVIDENCE_DIR,
	expect,
	PHONE,
	sleep,
	until,
	untilCount,
} from "./shared/basics.ts";
import { archiveList } from "./shared/calendar-and-archive.ts";
import { expectHeard, recordHeard, untilFocusOn } from "./shared/focus.ts";
import {
	endButton,
	endHeading,
	GUARD_OVER_MS,
	solveAll,
	tipButton,
} from "./shared/game.ts";
import {
	helpButton,
	menu,
	menuButton,
	openErase,
	openMenu,
} from "./shared/menu-and-tutorial.ts";
import { noonOf, pathOf, savedGame } from "./shared/puzzles.ts";
import {
	expectInKids,
	KIDS_TODAY,
	ORDINARY_DAY,
	openKidsSite,
} from "./shared/sites.ts";
import {
	breakAt,
	countLoads,
	LOST_ADVICE,
	newVisitor,
	phoneOn,
	saves,
	troubleNotice,
	untilLoads,
	untilOffline,
	visitorsOf,
} from "./shared/visitors.ts";

/** What `pnpm smoke errors` runs, in this order. */
export const JOURNEYS = [
	brokenPartsJourney,
	brokenPagesJourney,
	oddSavesJourney,
];

/** The texts of the page that takes a broken one's place, as a screen reader says them. */
const SAFE = " Lo que ya jugaste sigue guardado.";
const BROKEN = `No es culpa tuya. Vuelve a cargar la página para seguir jugando.${SAFE}`;
const KIDS_BROKEN = `No hiciste nada malo. Toca el botón para cargar la página otra vez.${SAFE}`;
const BROKEN_AGAIN = `Prueba más tarde, o juega otro rompecabezas.${SAFE}`;

/** From the next load on, nothing that `breakAt` broke is broken. The tab's name outlives a load; another script would not do, because WebKit has this one in its cache. */
async function mend(page: Page) {
	await page.evaluate(() => {
		window.name = "mended";
	});
}

interface Trouble {
	/** What breaks, see `breakAt`. */
	texts?: readonly string[];
	/** Runs before the page's own code, to break something of the browser. */
	init?: () => void;
	saved?: readonly (readonly [string, string])[];
	day?: number;
	dark?: boolean;
	motion?: boolean;
}

/** A page of the invented site, for somebody who has been here, on which something breaks. */
async function troubledPage(
	newContext: Browser["newContext"],
	{
		texts = [],
		init = () => {},
		saved = [],
		day = ORDINARY_DAY,
		dark = false,
		motion = false,
	}: Trouble,
) {
	const { pages } = await openKidsSite();
	const context = await newContext({
		viewport: PHONE,
		deviceScaleFactor: 2,
		reducedMotion: motion ? "no-preference" : "reduce",
		colorScheme: dark ? "dark" : "light",
	});
	await context.addInitScript(recordHeard);
	await context.addInitScript(
		(entries) => {
			for (const [key, value] of entries)
				if (localStorage.getItem(key) === null)
					localStorage.setItem(key, value);
		},
		[
			["conexiones:tutorial", "true"],
			["conexiones:tutorial:kids", "true"],
			...saved,
		] as const,
	);
	await context.addInitScript(init);
	const page = await context.newPage();
	await page.clock.setFixedTime(noonOf(day));
	if (texts.length > 0) await breakAt(page, texts);
	return {
		page,
		context,
		open: (path: string) => page.goto(`${pages.origin}${BASE}${path}`),
	};
}

/** Plays it in Chromium and in Safari's engine at once. */
async function alsoInSafari(
	play: (newContext: Browser["newContext"]) => Promise<unknown>,
) {
	const safari = await openBrowser("webkit");
	await Promise.all([play(newVisitor), play(visitorsOf(safari))]);
	await safari.close();
}

/** On the page: the document itself breaks at the next page, because what goes in its head cannot be put together. */
function breakDocument() {
	const { stringify } = JSON;
	JSON.stringify = (value: unknown, ...how: []) => {
		if ((value as { tag?: string } | null)?.tag) throw Error("broken");
		return stringify(value, ...how);
	};
}

/** The page that takes a broken one's place: its title has the focus and is not said again, the rest is said once. */
async function expectBroken(page: Page, title: string, text: string) {
	await untilFocusOn(
		page.getByRole("heading", { name: title, level: 1 }),
		`when the page says «${title}»`,
	);
	await expectHeard(page, [text], `with «${title}»`);
}

async function statsOf(page: Page) {
	return JSON.parse((await saves(page))["conexiones:stats"] ?? "null");
}

/** Whatever breaks beside the board, the game goes on, is saved and counts once. */
async function brokenPartsJourney() {
	const { ordinary } = await openKidsSite();
	const p = ordinary.words;
	const half = savedGame(p, "playing");
	const [[key]] = half as [[string, string]];

	const start = async (newContext: Browser["newContext"], trouble: Trouble) => {
		const site = await troubledPage(newContext, { saved: half, ...trouble });
		await site.open(pathOf(p));
		await site.page.locator("main [data-word]").first().waitFor();
		return site;
	};
	const expectWon = async (page: Page, what: string) => {
		await until(
			page,
			() => localStorage.getItem("conexiones:stats") !== null,
			`the game to count after ${what} broke`,
		);
		const { guesses } = JSON.parse((await saves(page))[key] ?? "null");
		const { played, won } = await statsOf(page);
		expect(
			guesses.length === 5 && played === 1 && won === 1,
			`the game should go on after ${what} broke, got ${guesses.length} guesses, ${played} played and ${won} won`,
		);
	};

	/** What the player opens or taps: it closes, and a notice says so. */
	const said: [what: string, Trouble, (page: Page) => Promise<unknown>][] = [
		["the tutorial", { texts: ["Reglas"] }, (page) => helpButton(page).click()],
		[
			"the menu",
			{ texts: ["Apariencia"], dark: true },
			(page) => menuButton(page).click(),
		],
		[
			"the question before the progress is erased",
			{ texts: ["¿Borrar tu progreso?"] },
			async (page) => {
				await openMenu(page);
				await menu(page)
					.getByRole("menuitem", { name: "Borrar progreso" })
					.click();
			},
		],
		[
			"a tap",
			{ texts: [".scrollIntoView"] },
			async (page) => {
				await tipButton(page).click();
				await sleep(GUARD_OVER_MS);
			},
		],
		[
			"every dialog of the browser",
			{
				init: () => {
					HTMLDialogElement.prototype.showModal = () => {
						throw Error("broken");
					};
				},
			},
			(page) => helpButton(page).click(),
		],
	];
	/** What nobody misses: nothing is said. */
	const silent: [what: string, Trouble][] = [
		[
			"the confetti",
			{
				motion: true,
				init: () => {
					HTMLElement.prototype.showPopover = () => {
						throw Error("broken");
					};
				},
			},
		],
		[
			"the sound",
			{
				init: () => {
					AudioContext.prototype.createGain = () => {
						throw Error("broken");
					};
				},
			},
		],
		["the top bar", { texts: ["Principal"] }],
		[
			"a script that is not ours",
			{
				init: () => {
					const add = () => {
						for (const src of [
							"chrome-extension://abcdefghijklmnopabcdefghijklmnop/x.js",
							"/another-project/x.js",
						])
							document.head.append(
								Object.assign(document.createElement("script"), {
									type: "module",
									src,
								}),
							);
					};
					// While React takes the page over, and all through the game.
					addEventListener("load", add);
					addEventListener("click", add);
				},
			},
		],
	];
	await alsoInSafari((newContext) =>
		Promise.all([
			...said.map(async ([what, trouble, open]) => {
				const { page, context } = await start(newContext, trouble);
				await open(page);
				const notice = troubleNotice(page);
				await notice.getByText(SAFE.trim()).waitFor();
				const goOn = notice.getByRole("button", { name: "Seguir" });
				await untilFocusOn(goOn, `after ${what} broke`);
				await goOn.click();
				await untilCount(notice, 0, "the notice");
				await until(
					page,
					() => document.activeElement !== document.body,
					`the focus after ${what} broke`,
				);
				await solveAll(page, p);
				await expectWon(page, what);
				await context.close();
			}),
			...silent.map(async ([what, trouble]) => {
				const { page, context } = await start(newContext, trouble);
				await page
					.getByRole("banner")
					.getByRole("link", { name: "Conexiones", exact: true })
					.waitFor();
				await solveAll(page, p);
				await untilFocusOn(endHeading(page), `after ${what} broke`);
				await expectWon(page, what);
				await untilCount(troubleNotice(page), 0, `the notices of ${what}`);
				await context.close();
			}),
			(async () => {
				const { page, context } = await start(newContext, {
					texts: ["Explicación de los grupos"],
				});
				await solveAll(page, p);
				await troubleNotice(page).waitFor();
				await expectWon(page, "the end screen");
				await page.keyboard.press("Escape");
				await untilCount(troubleNotice(page), 0, "the notice");
				await endButton(page).click();
				await troubleNotice(page).waitFor();
				await expectWon(page, "the end screen, again,");
				await context.close();
			})(),
			(async () => {
				const { page, context, open } = await troubledPage(newContext, {
					texts: ["Mes anterior"],
				});
				await open("/archivo");
				await expectHeard(
					page,
					["No pudimos mostrar el calendario. Lo demás sigue funcionando."],
					"without the calendar",
				);
				await archiveList(page).getByRole("link").first().click();
				await page.locator("main [data-word]").first().waitFor();
				await context.close();
			})(),
		]),
	);
	console.log(
		`✔ the game goes on, is saved and counts once when ${[...said, ...silent].map(([what]) => what).join(", ")}, the end screen or the calendar breaks, also in Safari's engine`,
	);
}

/** A page that breaks says so in Spanish with a way on, never loads again by itself, and touches no save. */
async function brokenPagesJourney(browser: Browser) {
	const { ordinary, themed, pages } = await openKidsSite();
	const half = savedGame(ordinary.words, "playing");
	const reload = (page: Page) =>
		page.getByRole("button", { name: "Volver a cargar" }).click();
	const expectWays = async (page: Page, expected: string) => {
		const ways = await page
			.locator("main a")
			.evaluateAll((all) =>
				all.map((a) => `${a.textContent}: ${a.getAttribute("href")}`),
			);
		expect(
			ways.join() === expected,
			`the ways on should be ${expected}, got ${ways}`,
		);
	};
	const TODAY = `Ir a los de hoy: ${BASE}/`;
	const KIDS_TODAY_LINK = `Ir al de hoy: ${BASE}/ninos`;

	const breaks = async (
		newContext: Browser["newContext"],
		shot: string,
		{ kids = false, dark = false },
	) => {
		const saved = kids ? savedGame(themed, "playing") : half;
		const { page, context, open } = await troubledPage(newContext, {
			texts: ["Tablero"],
			saved,
			dark,
			day: kids ? dayOf(KIDS_TODAY) : ORDINARY_DAY,
		});
		const loads = countLoads(page);
		await open(kids ? "/ninos" : pathOf(ordinary.words));
		await expectBroken(page, "Algo salió mal", kids ? KIDS_BROKEN : BROKEN);
		await expectWays(page, kids ? KIDS_TODAY_LINK : TODAY);
		if (kids) await expectInKids(page, "on a page that broke");
		const before = await saves(page);
		if (newContext === newVisitor)
			await page.screenshot({ path: join(EVIDENCE_DIR, `error-${shot}.png`) });
		await reload(page);
		await expectBroken(page, "Volvió a fallar", BROKEN_AGAIN);
		await expectWays(
			page,
			kids
				? `${KIDS_TODAY_LINK},Otros días: ${BASE}/ninos/dias`
				: `${TODAY},Ver el archivo: ${BASE}/archivo`,
		);
		if (newContext === newVisitor)
			await page.screenshot({
				path: join(EVIDENCE_DIR, `error-${shot}-again.png`),
			});
		await sleep(500);
		await untilLoads(loads, 2);
		const after = await saves(page);
		expect(
			saved.every(([key, value]) => after[key] === value) &&
				JSON.stringify(after) === JSON.stringify(before),
			"a page that breaks should touch nothing that is saved",
		);
		// Mended, it goes on where the player was.
		await mend(page);
		await reload(page);
		await untilCount(
			page.locator("main [data-word]"),
			16,
			"the board after the page broke",
		);
		await context.close();
	};

	/** Whoever has played nothing is told nothing about it. */
	const nothingSaved = async (newContext: Browser["newContext"]) => {
		const { page, context, open } = await troubledPage(newContext, {
			texts: ["Tablero"],
		});
		await open("/");
		await expectBroken(page, "Algo salió mal", BROKEN.replace(SAFE, ""));
		await context.close();
	};

	const brokenDocument = async (newContext: Browser["newContext"]) => {
		const { page, context, open } = await troubledPage(newContext, {
			saved: half,
			dark: true,
		});
		await open(pathOf(ordinary.words));
		await page.locator("main [data-word]").first().waitFor();
		await page.evaluate(breakDocument);
		await page
			.getByRole("banner")
			.getByRole("link", { name: "Archivo" })
			.click();
		await untilFocusOn(
			page.getByRole("heading", { name: "Algo salió mal", level: 1 }),
			"when the document breaks",
		);
		const { mode, sheets } = await page.evaluate(() => ({
			mode: document.documentElement.dataset.mode,
			sheets: getComputedStyle(document.body).minHeight,
		}));
		expect(
			mode === "dark" && sheets !== "0px" && sheets !== "auto",
			`a document that broke should keep its look, got ${mode} and a height of ${sheets}`,
		);
		await page
			.getByRole("banner")
			.getByRole("link", { name: "Conexiones", exact: true })
			.click();
		await page.locator("main [data-word]").first().waitFor();
		await context.close();
	};

	const unknown = async (newContext: Browser["newContext"]) => {
		const { page, context, open } = await troubledPage(newContext, {});
		for (const [path, title, way] of [
			["/nada", "Página no encontrada", TODAY],
			["/rompecabezas/99999", "Ese rompecabezas no existe", TODAY],
			["/ninos/99999", "Ese rompecabezas no existe", KIDS_TODAY_LINK],
		] as const) {
			await open(path);
			await page.getByRole("heading", { name: title, level: 1 }).waitFor();
			await expectWays(page, way);
		}
		await context.close();
	};

	/** The game's code does not arrive: the built page says it without any. */
	const noCode = async (newContext: Browser["newContext"]) => {
		const { page, context, open } = await troubledPage(newContext, {});
		const lost = /\/assets\/vendor-[^/]*\.js$/;
		await page.route(lost, (route) => route.abort());
		// The second is the shell, which has no page yet.
		for (const path of ["/", "/nada"]) {
			await open(path);
			await expectHeard(
				page,
				[`No pudimos cargar el juego${LOST_ADVICE}`],
				`without the code, at ${path},`,
			);
		}
		await open("/");
		await page.unroute(lost);
		await reload(page);
		await page.locator("main [data-word]").first().waitFor();
		await context.close();
	};

	await alsoInSafari((newContext) =>
		Promise.all([
			breaks(newContext, "light", {}),
			breaks(newContext, "dark", { dark: true }),
			breaks(newContext, "kids", { kids: true }),
			nothingSaved(newContext),
			brokenDocument(newContext),
			unknown(newContext),
			noCode(newContext),
		]),
	);

	// Without a network it is the same page: everything it needs is on the device.
	const phone = await phoneOn(browser, pages.site);
	await phone.context.clock.setSystemTime(noonOf(ORDINARY_DAY));
	const first = await phone.open("/");
	await untilOffline(first);
	await first.close();
	phone.pages.network = "down";
	const page = await phone.open(pathOf(ordinary.words));
	const tiles = page.locator("main [data-word]");
	await tiles.first().waitFor();
	await page.evaluate(breakDocument);
	await page.getByRole("banner").getByRole("link", { name: "Archivo" }).click();
	await page.getByRole("heading", { name: "Algo salió mal" }).waitFor();
	await page.getByRole("link", { name: "Ir a los de hoy" }).click();
	await tiles.first().waitFor();
	await phone.context.close();
	phone.pages.close();
	console.log(
		"✔ a page or a document that breaks, an unknown address and code that does not arrive all have a way on in Spanish, said once, without a loop, also in Safari's engine",
	);
}

/**
 * Opens the site with odd saves, plays on them and erases them. What the live
 * version saved is read as before; what cannot be read is never lost, except by
 * `Borrar progreso`.
 */
async function oddSavesJourney() {
	const { ordinary } = await openKidsSite();
	const p = ordinary.words;
	const GAME = `conexiones:puzzle:${p.id}`;
	const STATS = "conexiones:stats";
	const aside = (key: string) =>
		`conexiones:puzzle:aside:${key.slice("conexiones:".length)}:1`;
	const half = JSON.parse(LIVE_GAMES.half);
	const NEWER =
		"Hay una versión más nueva del juego. Aquí puedes jugar, pero quizá no se guarde.";

	interface OddSave {
		saved: Record<string, string>;
		/** Groups that are solved when it opens. */
		solved: number;
		/** Kept as they were, or else set aside. */
		untouched?: boolean;
		/** Games played, won and the streak, after one more win. */
		stats?: [played: number, won: number, streak: number];
	}
	const kinds: Record<string, OddSave> = {
		"the live version's": {
			saved: { ...LIVE_REST, [GAME]: LIVE_GAMES.half },
			solved: 2,
			stats: [3, 2, 1],
		},
		"a newer version's": {
			saved: {
				[GAME]: JSON.stringify({ ...half, v: 2, moves: [] }),
				[STATS]: '{"v":2,"games":40}',
			},
			solved: 0,
			untouched: true,
		},
		damaged: {
			saved: { [GAME]: LIVE_GAMES.half.slice(0, 200), [STATS]: "{40" },
			solved: 0,
			stats: [1, 1, 1],
		},
		"partly odd": {
			saved: {
				[GAME]: JSON.stringify({
					...half,
					guesses: [...half.guesses, ["odd", 3]],
				}),
				[STATS]:
					'{"v":1,"played":40,"won":30,"currentStreak":"odd","maxStreak":9,"lastWonDay":6}',
			},
			solved: 2,
			stats: [41, 31, 1],
		},
	};

	const play = async (
		newContext: Browser["newContext"],
		kind: string,
		{ saved, solved, untouched = false, stats }: OddSave,
	) => {
		const { page, context, open } = await troubledPage(newContext, {
			saved: Object.entries(saved),
			// Its own day, so that a win adds to the streak.
			day: dayOf(p.date),
		});
		await open(pathOf(p));
		const tiles = page.locator("main [data-word]");
		await tiles.first().waitFor();
		await untilCount(tiles, 16 - 4 * solved, `the board of saves, ${kind},`);
		await untilCount(
			page.getByText(NEWER),
			untouched ? 1 : 0,
			`the notice of a newer version, with saves, ${kind},`,
		);
		const whole = kind === "the live version's";
		const opened = await saves(page);
		if (whole)
			for (const [key, value] of Object.entries(saved))
				expect(opened[key] === value, `opening should not change ${key}`);

		await solveAll(page, {
			...p,
			groups: p.groups.filter(
				(group) =>
					solved === 0 ||
					!half.guesses.some((guess: string[]) =>
						guess.every((word) => group.words.includes(word)),
					),
			),
		} as Puzzle);
		await untilFocusOn(endHeading(page), `after a win on saves, ${kind}`);
		const after = await saves(page);
		for (const key of [GAME, STATS])
			if (!whole)
				expect(
					after[untouched ? key : aside(key)] === saved[key],
					`${key}, ${kind}, should still be there after a win`,
				);
		if (stats) {
			const { played, won, currentStreak } = JSON.parse(after[STATS] ?? "null");
			expect(
				[played, won, currentStreak].join() === stats.join(),
				`a win on stats, ${kind}, should give ${stats}, got ${[played, won, currentStreak]}`,
			);
		}

		await page.keyboard.press("Escape");
		const question = await openErase(page);
		await sleep(TIP_GUARD_MS);
		await question.getByRole("button", { name: "Borrar progreso" }).click();
		await untilCount(tiles, 16, "the board after the progress is erased");
		const left = await saves(page);
		const old = Object.keys(left).filter(
			(key) => key === STATS || key.includes(":aside:"),
		);
		expect(
			old.length === 0 && JSON.parse(left[GAME] ?? "null").v === 1,
			`\`Borrar progreso\` should erase saves, ${kind}, and leave [${old}]`,
		);
		await context.close();
	};

	/** With no room to set it aside, a damaged save stays where it is. */
	const full = async (newContext: Browser["newContext"]) => {
		const damaged = LIVE_GAMES.half.slice(0, 200);
		const { page, context, open } = await troubledPage(newContext, {
			saved: [[GAME, damaged]],
			init: () => {
				const { setItem } = Storage.prototype;
				addEventListener("DOMContentLoaded", () => {
					Storage.prototype.setItem = function (key, value) {
						if (this === localStorage)
							throw new DOMException("full", "QuotaExceededError");
						setItem.call(this, key, value);
					};
				});
			},
		});
		await open(pathOf(p));
		await page.locator("main [data-word]").first().waitFor();
		await solveAll(page, p);
		await untilFocusOn(endHeading(page), "after a win on a full device");
		expect(
			(await saves(page))[GAME] === damaged,
			"a damaged save should stay when there is no room to set it aside",
		);
		await context.close();
	};

	await alsoInSafari((newContext) =>
		Promise.all([
			...Object.entries(kinds).map(([kind, odd]) =>
				play(newContext, kind, odd),
			),
			full(newContext),
		]),
	);
	console.log(
		`✔ saves, ${Object.keys(kinds).join(", ")}, are played on, never lost, and erased by \`Borrar progreso\`, also in Safari's engine`,
	);
}
