import { rm } from "node:fs/promises";
import type { Browser, BrowserContext, Page } from "playwright";
import {
	type Group,
	isKids,
	type Puzzle,
	pictogramLabels,
	puzzleType,
} from "../../src/data/schema.ts";
import { monthOf } from "../../src/game/calendar.ts";
import { dateOf } from "../../src/game/daily.ts";
import { BASE, type PagesServer, servePages } from "../pages-server.ts";
import {
	expect,
	ORIGIN,
	PHONE,
	ROOT,
	sleep,
	watched,
} from "./shared/basics.ts";
import {
	archiveList,
	dailyHeading,
	daySwitch,
} from "./shared/calendar-and-archive.ts";
import {
	endButton,
	gamesPlayed,
	solveAll,
	solveGroup,
	takeTip,
} from "./shared/game.ts";
import { countSwitch, expectSwitch } from "./shared/menu-and-tutorial.ts";
import {
	blue,
	everyPlayable,
	green,
	kidsPuzzles,
	lastDay,
	missingId,
	monthFileOf,
	noonOf,
	other,
	pathOf,
	pictogram,
	playable,
	purple,
	puzzle,
	savedGame,
	todayId,
	yellow,
} from "./shared/puzzles.ts";
import { earlierSite, kidsIcon } from "./shared/sites.ts";
import {
	comeBack,
	countLoads,
	isCount,
	LOST_TITLE,
	published,
	untilLoads,
	untilOffline,
} from "./shared/visitors.ts";

/** What `pnpm smoke metrics` runs, in this order. */
export const JOURNEYS = [metricsJourneys];

/** Where the site is published. Only there does it count. */
const PUBLISHED = "https://ernestor.github.io";
/** By then a page has counted all it will (`FIRST_COUNT_MS` in src/metrics/page.ts, and some more). */
const COUNTED_MS = 1500;

/** All about the statistics. Side by side, because most of the time each waits to see that nothing is counted. */
async function metricsJourneys(browser: Browser) {
	await Promise.all(
		[
			visitsJourney,
			gamesCountedJourney,
			kidsNotCountedJourney,
			lostCountsJourney,
			notCountedJourney,
			lateMonthCountsJourney,
		].map((journey) => journey(browser)),
	);
}

interface PublishedPhone {
	context: BrowserContext;
	/** A new tab, at a path of the site. */
	open: (path: string) => Promise<Page>;
	/** Every count since the last look, in order: `easy-won tips-2`. */
	counted: () => string[];
	/** What happens to a count: the counter takes it, an ad blocker stops it, or it never answers. */
	counter: "up" | "blocked" | "stuck" | "broken";
	/** Every address asked for anything. */
	origins: Set<string>;
	pages: PagesServer;
	close: () => Promise<void>;
}

type TilesWindow = Window & { tilesAtCount?: number };

/** Init script: how many tiles there are in the moment when the page first counts something. */
function recordTiles() {
	const page = window as unknown as TilesWindow;
	const fetch = window.fetch;
	window.fetch = (input, init) => {
		if (String(input).includes("goatcounter"))
			page.tilesAtCount ??= document.querySelectorAll("[data-word]").length;
		return fetch(input, init);
	};
}

/**
 * A phone on the published site, address and all, which this computer answers
 * with the build under test. No count leaves it: each is written down, with a
 * check that it has nothing in it but what a count may say.
 */
async function publishedPhone(
	browser: Browser,
	{ offline = false, driven = false } = {},
): Promise<PublishedPhone> {
	const pages = await servePages(ROOT, 0);
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
		serviceWorkers: offline ? "allow" : "block",
	});
	published.add(context);
	context.on("weberror", (error) => {
		throw error.error();
	});
	if (!driven)
		await context.addInitScript(() =>
			Object.defineProperty(Navigator.prototype, "webdriver", {
				get: () => false,
			}),
		);
	await context.addInitScript(recordTiles);
	const sent: string[] = [];
	const phone: PublishedPhone = {
		context,
		open: async (path) => {
			const page = await context.newPage();
			await page.goto(`${PUBLISHED}${BASE}${path}`);
			return page;
		},
		counted: () => sent.splice(0),
		counter: "up",
		origins: new Set(),
		pages,
		close: async () => {
			await context.close();
			published.delete(context);
			pages.close();
		},
	};
	context.on("request", (request) => {
		if (!/^(blob|data):/.test(request.url()))
			phone.origins.add(new URL(request.url()).origin);
	});
	await context.route(`${PUBLISHED}/**`, async (route) => {
		const url = route.request().url().replace(PUBLISHED, pages.origin);
		const response = await route.fetch({ url }).catch(() => null);
		await (response
			? route.fulfill({ response })
			: route.abort("internetdisconnected"));
	});
	await context.route(
		(url) => isCount(url.href),
		async (route) => {
			const request = route.request();
			const url = new URL(request.url());
			const { p, r, ...rest } = Object.fromEntries(url.searchParams);
			const headers = await request.allHeaders();
			expect(
				`${url.origin}${url.pathname}` ===
					"https://ernestor.goatcounter.com/count" &&
					request.method() === "POST" &&
					request.postData() === null &&
					Object.keys(rest).every((key) => ["t", "e", "ns"].includes(key)) &&
					headers.cookie === undefined &&
					(headers.referer ?? `${PUBLISHED}/`) === `${PUBLISHED}/`,
				`a count should carry its name, its title and nothing else, got ${request.method()} ${url} with ${JSON.stringify(headers)}`,
			);
			sent.push(r ? `${p} ${r}` : (p as string));
			if (phone.counter === "blocked") await route.abort("blockedbyclient");
			else if (phone.counter === "broken") await route.fulfill({ status: 500 });
			else if (phone.counter === "up") await route.fulfill({ status: 200 });
		},
	);
	return phone;
}

/** Asserts what was counted since the last look: all of it, and nothing more in the moment after. */
async function expectCounted(
	phone: PublishedPhone,
	expected: string[],
	when: string,
) {
	const counted: string[] = [];
	const look = () => counted.push(...phone.counted());
	for (let i = 0; i < 100 && counted.length < expected.length; i++) {
		await sleep(50);
		look();
	}
	// What counts does so at once, except on a page that has just loaded.
	await sleep(expected.length > 0 ? 300 : COUNTED_MS);
	look();
	expect(
		counted.join() === expected.join(),
		`${when} should count [${expected}], got [${counted}]`,
	);
}

/** Plays four wrong guesses, each one word away from a group. */
async function loseAll(page: Page, p: Puzzle) {
	const board = page.getByLabel("Tablero");
	const labels = pictogramLabels(p);
	for (const [i, group] of p.groups.entries()) {
		const next = p.groups[(i + 1) % 4] as Group;
		for (const word of [...group.words.slice(0, 3), next.words[0]])
			await board
				.getByRole("button", { name: labels?.[word] ?? word, exact: true })
				.click();
		await page.getByRole("button", { name: "Enviar" }).click();
		if (i < 3)
			await page.getByRole("button", { name: "Deseleccionar todo" }).click();
	}
	await endButton(page).waitFor();
}

/** A visit to each page counts once, after the board is there, whatever the player does on it and however often they come by. */
async function visitsJourney(browser: Browser) {
	const phone = await publishedPhone(browser);
	const page = await phone.open("/");
	await expectCounted(phone, ["/"], "the home page");
	const tiles = await page.evaluate(
		() => (window as unknown as TilesWindow).tilesAtCount,
	);
	expect(
		tiles === 16,
		`the board should be there before anything is counted, got ${tiles} tiles`,
	);
	await daySwitch(page).getByRole("link").last().click();
	await expectCounted(phone, [], "another puzzle of the day");

	const nav = page.getByRole("navigation", { name: "Principal" });
	await nav.getByRole("link", { name: "Archivo" }).click();
	await expectCounted(phone, ["/archivo"], "the archive");
	await page.getByRole("button", { name: "Media", exact: true }).click();
	await page.getByRole("button", { name: "Mes anterior" }).click();
	await expectCounted(phone, [], "a filter and another month");
	await page.goto(`${PUBLISHED}${BASE}/archivo`);
	await expectCounted(phone, ["/archivo"], "the archive, loaded again");
	const row = archiveList(page).getByRole("link");
	await row.first().click();
	await expectCounted(phone, ["/rompecabezas"], "a puzzle of the archive");
	await page.goBack();
	await row.last().click();
	await page.getByLabel("Tablero").waitFor();
	await expectCounted(phone, [], "the archive and a puzzle once more");

	// An app that stays open: a glance at another app is the same visit, and the next day is another.
	await comeBack(page);
	await expectCounted(phone, [], "coming back after a moment");
	await phone.context.clock.setSystemTime(noonOf(lastDay + 1));
	await comeBack(page);
	await expectCounted(phone, ["/rompecabezas"], "coming back the next day");

	for (const path of ["/nada", `/rompecabezas/${missingId}`]) {
		await page.goto(`${PUBLISHED}${BASE}${path}`);
		await expectCounted(phone, [], `${path}, which does not exist`);
	}
	console.log("✔ each page counts once a visit, after the board");
	await phone.close();
}

/** A puzzle counts when it starts and when it ends, each once per device: a reload, an old result and other tabs add nothing. */
async function gamesCountedJourney(browser: Browser) {
	const phone = await publishedPhone(browser);
	const type = puzzleType(puzzle);
	const path = `/rompecabezas/${puzzle.id}`;
	// Three tabs that were open before the puzzle was played in a fourth.
	const played = await phone.open(path);
	const shuffled = await phone.open(path);
	const second = await phone.open(path);
	const page = await phone.open(path);
	for (const tab of [played, shuffled, second, page])
		await tab.getByLabel("Tablero").getByRole("button").first().waitFor();
	await sleep(COUNTED_MS);
	phone.counted();

	await takeTip(page);
	await takeTip(page);
	await page.getByRole("button", { name: "Mezclar" }).click();
	await expectCounted(phone, [], "asking for tips and shuffling");
	await solveGroup(page, puzzle, yellow);
	await expectCounted(phone, ["play", `${type}-started`], "the first guess");
	await page.reload();
	await expectCounted(phone, ["/rompecabezas"], "a reload halfway");
	for (const group of [green, blue, purple])
		await solveGroup(page, puzzle, group);
	await page.getByRole("dialog").waitFor();
	await expectCounted(
		phone,
		[`${type}-won tips-2`, `${type}-tips`],
		"a win with two tips",
	);
	await page.reload();
	await page.getByRole("dialog").waitFor();
	await expectCounted(phone, ["/rompecabezas"], "opening an old result");

	await shuffled.getByRole("button", { name: "Mezclar" }).click();
	await shuffled.reload();
	await shuffled.getByRole("dialog").waitFor();
	await expectCounted(
		phone,
		["/rompecabezas"],
		"shuffling in a tab from before, which keeps the result",
	);
	await solveAll(second, puzzle);
	await second.getByRole("dialog").waitFor();
	await expectCounted(phone, [], "winning it in a tab from before");
	const shown = await second
		.getByRole("dialog")
		.locator("dl > div")
		.allInnerTexts();
	expect(
		["Jugados 1", "Ganados 1"].every((stat) =>
			shown.some((text) => text.replace(/\s+/g, " ") === stat),
		),
		`that tab should show the stats with the win in them, got ${JSON.stringify(shown)}`,
	);
	await solveGroup(played, puzzle, yellow);
	await played.reload();
	for (const group of [green, blue, purple])
		await solveGroup(played, puzzle, group);
	await played.getByRole("dialog").waitFor();
	await expectCounted(
		phone,
		["/rompecabezas"],
		"playing it again in a tab from before",
	);
	expect(
		(await gamesPlayed(played)) === 1,
		`one puzzle should count once in the stats, got ${await gamesPlayed(played)}`,
	);
	console.log("✔ a win and its tips count once, whatever tab it is in");

	// Another type of words, and pictures, lost and without tips.
	const words = playable.find(
		(p) => p.tiles !== "pictogram" && puzzleType(p) !== type,
	);
	for (const p of [words, pictogram]) {
		if (!p) continue;
		await page.goto(`${PUBLISHED}${BASE}/rompecabezas/${p.id}`);
		await expectCounted(phone, ["/rompecabezas"], `opening #${p.id}`);
		await loseAll(page, p);
		await expectCounted(
			phone,
			["play", `${puzzleType(p)}-started`, `${puzzleType(p)}-lost tips-0`],
			`losing #${p.id}`,
		);
	}
	console.log("✔ a loss counts by its type");
	await phone.close();
}

/** A page that waits for its month counts as any other. Without it there is no game to count, `Reintentar` is the same visit, and so is, for GoatCounter, a page that loads itself again. */
async function lateMonthCountsJourney(browser: Browser) {
	const phone = await publishedPhone(browser);
	const month = /\/(puzzles|kids)-[^/]*\.json$/;
	const [won] = savedGame(puzzle, "won");
	const page = await phone.context.newPage();
	await page.addInitScript(([key, value]) => {
		if (key && value && !localStorage.getItem(key))
			localStorage.setItem(key, value);
	}, won ?? []);
	const lost = page.getByRole("heading", { name: LOST_TITLE });
	const again = page.getByRole("button", { name: "Reintentar" });
	for (const [p, visit] of [
		[puzzle, ["/rompecabezas"]],
		[other, ["/rompecabezas"]],
		[kidsPuzzles[0] as Puzzle, []],
	] as [Puzzle, string[]][]) {
		await page.route(month, (route) => route.abort());
		await page.goto(`${PUBLISHED}${BASE}${pathOf(p)}`);
		await lost.waitFor();
		await expectCounted(phone, visit, `#${p.id} without its month`);
		await again.click();
		await page.getByText("Todavía no se puede.").waitFor();
		await page.unroute(month);
		await again.click();
		await (p === puzzle
			? page.getByRole("dialog")
			: page.getByLabel("Tablero")
		).waitFor();
		await expectCounted(phone, [], `#${p.id}, when its month came after all`);
	}
	await page.goto(`${PUBLISHED}${BASE}${pathOf(other)}`);
	await expectCounted(phone, ["/rompecabezas"], `#${other.id}, whole`);
	await solveGroup(page, other, other.groups[0]);
	await expectCounted(
		phone,
		["play", `${puzzleType(other)}-started`],
		"its first guess",
	);

	const old = playable.find(
		(p) => monthOf(p.date) !== monthOf(dateOf(lastDay)),
	);
	if (old) {
		const site = await earlierSite(monthFileOf(old));
		phone.pages.site = site;
		phone.pages.sticks = (file) => file.endsWith("-earlier0.json");
		phone.pages.network = "stuck";
		await page.goto(`${PUBLISHED}${BASE}/archivo?mes=${monthOf(old.date)}`);
		await expectCounted(phone, ["/archivo"], "the archive of an old version");
		const loads = countLoads(page);
		// Before the month fails: a click while the archive loads itself again is lost.
		await page
			.getByRole("link", {
				name: new RegExp(`^Rompecabezas #${old.id}(?!\\d)`),
			})
			.click();
		await page.waitForURL(`**${pathOf(old)}`);
		phone.pages.site = ROOT;
		phone.pages.network = "up";
		await untilLoads(loads, 1);
		await page
			.locator("main [data-word]")
			.or(page.getByRole("dialog"))
			.first()
			.waitFor();
		await sleep(COUNTED_MS);
		// Twice when the old page had the time to count: its address alone, which GoatCounter keeps once a visit.
		const visits = phone.counted();
		expect(
			[1, 2].includes(visits.length) &&
				visits.every((name) => name === "/rompecabezas"),
			`a page that loads itself again should count as that page and nothing else, got [${visits}]`,
		);
		await rm(site, { recursive: true, force: true });
	}
	console.log(
		"✔ a page without its month counts as one visit, and no game, whatever it takes to get it",
	);
	await phone.close();
}

/** Nothing of the kids section counts, nor going there or coming back from it. */
async function kidsNotCountedJourney(browser: Browser) {
	const kids = everyPlayable.filter(isKids);
	const [child] = kids;
	expect(child, "there should be a kids puzzle");
	const phone = await publishedPhone(browser);
	const page = await phone.open("/ninos");
	await page.getByLabel("Tablero").getByRole("button").first().waitFor();
	await expectCounted(phone, [], "the kids puzzle of today");
	await page.goto(`${PUBLISHED}${BASE}${pathOf(child)}`);
	await takeTip(page);
	await solveAll(page, child);
	await page.getByRole("dialog").waitFor();
	await expectCounted(phone, [], "a kids win with a tip");
	await page
		.getByRole("dialog")
		.getByRole("link", { name: "Otros días" })
		.click();
	await page.getByRole("grid").waitFor();
	await expectCounted(phone, [], "the kids calendar");
	// The number of a kids puzzle in an ordinary address, which moves to the section.
	const another = kids[1] ?? child;
	await page.goto(`${PUBLISHED}${BASE}/rompecabezas/${another.id}`);
	await page.waitForURL(`**/ninos/${another.id}`);
	await loseAll(page, another);
	await comeBack(page);
	await expectCounted(phone, [], "a kids loss, from an ordinary link");
	expect(
		[...phone.origins].join() === PUBLISHED,
		`the kids section should ask nobody else for anything, got ${[...phone.origins]}`,
	);

	await page
		.getByRole("banner")
		.getByRole("link", { name: "Conexiones" })
		.click();
	await expectCounted(phone, ["/"], "the ordinary game after it");
	await kidsIcon(page).click();
	await page.waitForURL("**/ninos");
	await expectCounted(phone, [], "going to the kids section");
	await page.goBack();
	await dailyHeading(page, todayId(lastDay)).waitFor();
	await expectCounted(phone, [], "coming back from it");

	// Off to the kids section before the home page counts, on a slow network: the address is the section's while the page is still the home page.
	const hasty = await phone.open("/");
	const held: string[] = [];
	let release = () => {};
	const network = new Promise<void>((resolve) => {
		release = resolve;
	});
	await phone.context.route(`${PUBLISHED}${BASE}/assets/**`, async (route) => {
		held.push(route.request().url());
		await network;
		await route.fallback();
	});
	await kidsIcon(hasty).click();
	await hasty.waitForURL("**/ninos");
	expect(
		held.length > 0 &&
			(await dailyHeading(hasty, todayId(lastDay)).isVisible()),
		"the home page should still be there while the kids section loads",
	);
	// Meanwhile the moment comes when the home page would count, and then the section opens without its puzzle.
	await expectCounted(phone, [], "the way to the kids section");
	await hasty.getByText("Cargando el rompecabezas").waitFor();
	release();
	await hasty
		.getByRole("banner")
		.getByRole("link", { name: "Días", exact: true })
		.waitFor();
	await expectCounted(phone, [], "the kids section, there at last");
	console.log("✔ nothing of the kids section counts");
	await phone.close();
}

/** The game does not notice a counter that is blocked, broken or silent, nor a missing network, and no count is kept for later. */
async function lostCountsJourney(browser: Browser) {
	for (const counter of ["blocked", "broken", "stuck"] as const) {
		const phone = await publishedPhone(browser);
		phone.counter = counter;
		const page = await phone.open(`/rompecabezas/${puzzle.id}`);
		await solveAll(page, puzzle);
		await page.getByRole("dialog").getByText("¡Perfecto!").waitFor();
		await sleep(COUNTED_MS);
		const tried = phone.counted().sort().join();
		const type = puzzleType(puzzle);
		expect(
			tried ===
				["/rompecabezas", "play", `${type}-started`, `${type}-won tips-0`]
					.sort()
					.join(),
			`a ${counter} counter should be asked once for each count, got ${tried}`,
		);
		await phone.close();
	}
	console.log("✔ the game plays the same with a blocked or silent counter");

	const phone = await publishedPhone(browser, { offline: true });
	const first = await phone.open("/");
	await untilOffline(first);
	await expectCounted(phone, ["/"], "the visit with a network");
	phone.pages.network = "down";
	phone.counter = "blocked";
	await first.close();
	const page = await phone.open(`/rompecabezas/${puzzle.id}`);
	await solveAll(page, puzzle);
	await page.getByRole("dialog").getByText("¡Perfecto!").waitFor();
	await sleep(COUNTED_MS);
	phone.counted();
	phone.pages.network = "up";
	phone.counter = "up";
	await page.reload();
	await page.getByRole("dialog").waitFor();
	await expectCounted(
		phone,
		["/rompecabezas"],
		"the network that is back, for the new visit alone,",
	);
	const kept = await page.evaluate(async () => {
		const urls: string[] = [];
		for (const name of await caches.keys())
			for (const request of await (await caches.open(name)).keys())
				urls.push(request.url);
		return urls;
	});
	expect(
		kept.length > 0 && !kept.some(isCount),
		"the service worker should keep the site and nothing of the counter",
	);
	console.log("✔ offline the game plays, and its counts are gone for good");
	await phone.close();
}

/** Who does not count: any other address, a browser that a script drives, and a device that was left out, on the page about privacy or by GoatCounter's link. */
async function notCountedJourney(browser: Browser) {
	const local = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	await local.addInitScript(() =>
		Object.defineProperty(Navigator.prototype, "webdriver", {
			get: () => false,
		}),
	);
	const preview = watched(await local.newPage());
	await preview.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await solveAll(preview, puzzle);
	await preview.getByRole("dialog").waitFor();
	// The context's own guard (`visitorsOf`) fails if it counts.
	await sleep(COUNTED_MS);
	await local.close();

	const driven = await publishedPhone(browser, { driven: true });
	const test = await driven.open(`/rompecabezas/${puzzle.id}`);
	await solveAll(test, puzzle);
	await test.getByRole("dialog").waitFor();
	await expectCounted(driven, [], "a browser that a script drives");
	await driven.close();

	const phone = await publishedPhone(browser);
	const page = await phone.open("/");
	await expectCounted(phone, ["/"], "a device that counts");
	/** Open all the while in another tab, which follows. */
	const privacy = await phone.open("/privacidad");
	await expectSwitch(privacy, true, "until the device is left out");
	await expectCounted(phone, [], "the page about privacy");
	await countSwitch(privacy).click();
	await expectSwitch(privacy, false, "after a tap");
	await page.goto(`${PUBLISHED}${BASE}/rompecabezas/${puzzle.id}`);
	await solveAll(page, puzzle);
	await page.getByRole("dialog").waitFor();
	await expectCounted(phone, [], "a device that was left out");
	await privacy.reload();
	await expectSwitch(privacy, false, "after a reload");
	await countSwitch(privacy).click();
	await expectSwitch(privacy, true, "after another tap");
	await page.goto(`${PUBLISHED}${BASE}/`);
	await expectCounted(phone, ["/"], "the device, taken back in");

	const said: string[] = [];
	page.on("dialog", (dialog) => {
		said.push(dialog.message());
		void dialog.accept();
	});
	// Without the slash, as GoatCounter's settings page links to it.
	await page.goto("about:blank");
	await page.goto(`${PUBLISHED}${BASE}#toggle-goatcounter`);
	await dailyHeading(page, todayId(lastDay)).waitFor();
	await expectCounted(phone, [], "GoatCounter's own link");
	expect(
		said.join() === "Este dispositivo ya no cuenta en las estadísticas." &&
			new URL(page.url()).hash === "",
		`the link should say what it did and go away, got [${said}] at ${page.url()}`,
	);
	await expectSwitch(privacy, false, "after the link, in another tab");
	await page.reload();
	await dailyHeading(page, todayId(lastDay)).waitFor();
	await expectCounted(phone, [], "a reload after it");
	// Typed into the address of the open page, which loads nothing.
	await page.evaluate(() => {
		location.hash = "#toggle-goatcounter";
	});
	await expectCounted(phone, ["/"], "the link once more");
	expect(
		said.at(-1) === "Este dispositivo cuenta en las estadísticas.",
		`the link should take the device back in, got [${said}]`,
	);
	await expectSwitch(privacy, true, "after the link once more");
	privacy.on("dialog", (dialog) => void dialog.accept());
	await privacy.evaluate(() => {
		location.hash = "#toggle-goatcounter";
	});
	await expectSwitch(privacy, false, "after the link, on its own page");
	console.log(
		"✔ previews, scripts and devices that were left out do not count",
	);
	await phone.close();
}
