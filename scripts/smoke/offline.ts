import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Browser, Locator } from "playwright";
import { type PuzzleFile, puzzleSchema } from "../../src/data/puzzleFile.ts";
import { isKids, type Puzzle } from "../../src/data/schema.ts";
import { dayName, monthOf } from "../../src/game/calendar.ts";
import { dateOf, isOpen } from "../../src/game/daily.ts";
import { testPuzzle } from "../../src/game/fixtures.ts";
import { HASHED_FOLDER } from "../../src/offline/releases.ts";
import { BASE } from "../pages-server.ts";
import {
	boxOf,
	EVIDENCE_DIR,
	expect,
	PHONE,
	ROOT,
	sleep,
	until,
	untilCount,
} from "./shared/basics.ts";
import {
	archiveList,
	dailyHeading,
	expectArchiveDays,
	lockedNotice,
} from "./shared/calendar-and-archive.ts";
import {
	clueText,
	expectTips,
	mistakeDots,
	pressed,
	solveAll,
	solveGroup,
	takeTip,
	untilPlayed,
} from "./shared/game.ts";
import {
	countSwitch,
	helpButton,
	menuButton,
	openMenu,
	openRules,
	tapSound,
	tutorial,
} from "./shared/menu-and-tutorial.ts";
import {
	blue,
	byTier,
	everyPlayable,
	green,
	lastDay,
	midnightOf,
	missingId,
	nextDay,
	noonOf,
	other,
	pathOf,
	pictogram,
	puzzle,
	puzzlesFor,
	todayId,
	yellow,
} from "./shared/puzzles.ts";
import { buildSite, writePuzzle } from "./shared/sites.ts";
import {
	comeBack,
	countLoads,
	phoneOn,
	saves,
	untilLoads,
	untilOffline,
} from "./shared/visitors.ts";

/** What `pnpm smoke offline` runs, in this order. */
export const JOURNEYS = [
	installJourney,
	safeAreaJourney,
	offlineJourney,
	offlineMidnightJourney,
	deployJourney,
	halfUpdateJourney,
	openGameJourney,
	slowNetworkJourney,
	lostRequestJourney,
	fullPhoneJourney,
	retireJourney,
];

/** The later deploys that this run has built. */
const deploys = new Map<string, Promise<Deploy>>();

/** A puzzle nobody will ever play, for a deploy that changes what today shows and for screenshots that spoil nothing. */
function inventedPuzzle(date: string): PuzzleFile {
	return puzzleSchema.parse({
		...testPuzzle,
		id: Math.max(...everyPlayable.map(({ id }) => id)) + 1,
		difficulty: "medium",
		theme: "navidad",
		date,
	});
}

interface Deploy {
	site: string;
	/** The puzzle that this deploy adds, for the day after the last one that the others have. */
	puzzle: Puzzle;
}

/**
 * The site of a later deploy, built for real from a copy of the repo with one
 * more puzzle, for `nextDay`: `next`, or `retired`, without offline play.
 */
function buildDeploy(kind: "next" | "retired"): Promise<Deploy> {
	const build = async (): Promise<Deploy> => {
		const added = inventedPuzzle(dateOf(nextDay));
		const site = await buildSite(kind, async (copy) => {
			await writePuzzle(copy, added);
			if (kind !== "retired") return;
			const file = join(copy, "src", "offline", "switch.ts");
			const code = await readFile(file, "utf8");
			const off = code.replace("OFFLINE_PLAY = true", "OFFLINE_PLAY = false");
			expect(off !== code, "offline play should have a switch to turn off");
			await writeFile(file, off);
		});
		return { site, puzzle: added };
	};
	const started = deploys.get(kind) ?? build();
	deploys.set(kind, started);
	return started;
}

/** The site can be installed, looks right on the home screen, and says how to get there, except inside the app. */
async function installJourney(browser: Browser) {
	const { site, puzzle: invented } = await buildDeploy("next");
	const { pages, context, open } = await phoneOn(browser, site);
	const page = await open(`/rompecabezas/${invented.id}`);
	await untilOffline(page);
	const devtools = await context.newCDPSession(page);
	const { url, errors } = await devtools.send("Page.getAppManifest");
	expect(
		url === `${pages.origin}${BASE}/manifest.webmanifest` &&
			errors.length === 0,
		`the manifest should parse, got ${url} ${JSON.stringify(errors)}`,
	);
	const { installabilityErrors } = await devtools.send(
		"Page.getInstallabilityErrors",
	);
	expect(
		installabilityErrors.length === 0,
		`Chrome should offer to install the site, got ${JSON.stringify(installabilityErrors)}`,
	);
	const manifest = await (await context.request.get(url)).json();
	const touchIcon = await page
		.locator('link[rel="apple-touch-icon"]')
		.getAttribute("href");
	for (const src of [
		...manifest.icons.map((icon: { src: string }) => icon.src),
		touchIcon,
	]) {
		const icon = await context.request.get(new URL(src, url).href);
		expect(
			icon.ok() && icon.headers()["content-type"] === "image/png",
			`${src} should be a PNG`,
		);
	}
	console.log("✔ the site can be installed");

	const help = page.getByRole("heading", {
		name: "Juega desde tu pantalla de inicio",
	});
	expect(!(await help.isVisible()), "the install help should wait to be asked");
	await openRules(page);
	await help.waitFor();
	for (const text of ["«Agregar a Inicio»", "«Instalar»"])
		expect(
			await page.getByText(text).first().isVisible(),
			`the install help should name ${text}`,
		);
	await help.scrollIntoViewIfNeeded();
	const shot = join(EVIDENCE_DIR, "install-help.png");
	await page.screenshot({ path: shot });

	// Chromium cannot pretend to be installed, so the rule for the app is applied to the tab.
	const app = await browser.newContext({ viewport: PHONE });
	await app.clock.setSystemTime(noonOf(nextDay));
	const inApp = await app.newPage();
	await inApp.route("**/*.css", async (route) => {
		const response = await route.fetch();
		const css = await response.text();
		const rule = /\(display-mode:\s*standalone\)/g;
		expect(rule.test(css), "the styles should know the installed app");
		await route.fulfill({
			response,
			body: css.replace(rule, "(display-mode: browser)"),
		});
	});
	await inApp.goto(`${pages.origin}${BASE}/rompecabezas/${invented.id}`);
	await openRules(inApp);
	await inApp.getByText("Toca cuatro palabras").waitFor();
	expect(
		!(await inApp
			.getByText("Juega desde tu pantalla de inicio", { exact: true })
			.isVisible()),
		"the installed app should not explain how to install it",
	);
	console.log(
		`✔ the help says how to install it, but not in the app (${shot})`,
	);
	await app.close();
	await context.close();
	pages.close();
}

/** With a notch and a home indicator, nothing sits under them, and both pages are reachable without browser buttons. */
async function safeAreaJourney(browser: Browser) {
	const { site, puzzle: invented } = await buildDeploy("next");
	const { pages, context, open } = await phoneOn(browser, site);
	const page = await open(`/rompecabezas/${invented.id}`);
	const insets = { top: 59, bottom: 34 };
	const devtools = await context.newCDPSession(page);
	await devtools.send("Emulation.setSafeAreaInsetsOverride", { insets });
	const clear = async (locator: Locator, what: string) => {
		const box = await boxOf(locator);
		expect(
			box.y >= insets.top && box.y + box.height <= PHONE.height - insets.bottom,
			`${what} should be clear of the notch and the home indicator, got ${box.y} to ${box.y + box.height}`,
		);
	};
	const links = page.getByRole("navigation", { name: "Principal" });
	await clear(links, "the links between pages");
	await clear(menuButton(page), "the menu's button");
	await clear(await openMenu(page), "the open menu");
	await page.keyboard.press("Escape");
	await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
	await clear(helpButton(page), "the end of the page");
	await helpButton(page).click();
	const help = tutorial(page);
	for (const name of ["Cerrar", "Siguiente"])
		await clear(
			help.getByRole("button", { name, exact: true }),
			`${name}, in the tutorial,`,
		);
	await help.getByRole("button", { name: "Reglas" }).click();
	await help.evaluate((dialog) => dialog.scrollTo(0, dialog.scrollHeight));
	await clear(help.locator("p").last(), "the end of the rules");
	await help.evaluate((dialog) => dialog.scrollTo(0, 0));
	await help.getByRole("button", { name: "Cerrar" }).click();

	await page.evaluate(() => scrollTo(0, 0));
	await links.getByRole("link", { name: "Archivo" }).click();
	await page.getByRole("heading", { name: "Archivo" }).waitFor();
	await links.getByRole("link", { name: "Hoy" }).click();
	await dailyHeading(page, invented.id).waitFor();
	await solveAll(page, invented);
	const dialog = page.getByRole("dialog");
	await dialog.waitFor();
	await clear(dialog.locator("> div").first(), "the end screen");
	const shot = join(EVIDENCE_DIR, "safe-area-end.png");
	await page.screenshot({ path: shot });
	console.log(`✔ the notch and the home indicator cover nothing (${shot})`);
	await context.close();
	pages.close();
}

/** One visit to the daily puzzle with a network; then, without one, every page opens and the game works whole. */
async function offlineJourney(browser: Browser) {
	const { pages, context, open } = await phoneOn(browser, ROOT);
	const first = await open("/");
	await untilOffline(first);
	await first.close();
	pages.network = "down";

	const page = await open("/");
	await dailyHeading(page, todayId(nextDay)).waitFor();
	const tiles = page.getByLabel("Tablero").getByRole("button");
	const start = Date.now();
	for (const p of everyPlayable) {
		if (!isOpen(p, nextDay)) continue;
		await page.goto(`${pages.origin}${BASE}${pathOf(p)}`);
		const name = isKids(p) ? `del ${dayName(p.date)}` : `#${p.id}`;
		await page
			.getByRole("heading", { name: `Rompecabezas ${name}`, exact: true })
			.waitFor();
		await untilCount(tiles, 16, `the board of #${p.id}`);
		if (p.tiles !== "pictogram") continue;
		await page.evaluate(() => document.fonts.ready);
		expect(
			await page.evaluate(
				(glyphs) => document.fonts.check('32px "Noto Emoji"', glyphs),
				p.words.join(""),
			),
			`#${p.id} should have its drawings offline`,
		);
	}
	// About 0.1 s each. A placeholder that is held for a moment, although the file is on the device, takes 0.8.
	const seconds = (Date.now() - start) / 1000 / everyPlayable.length;
	expect(
		seconds < 0.6,
		`a puzzle should open at once offline, took ${seconds.toFixed(2)} s`,
	);
	const linked = await page.evaluate(() =>
		Promise.all(
			[
				...document.querySelectorAll<HTMLLinkElement>(
					'link[href]:not([rel="apple-touch-icon"])',
				),
			].map(({ href }) => fetch(href).then(({ ok }) => ok)),
		),
	);
	expect(
		linked.length > 0 && linked.every(Boolean),
		"everything a page links to should be on the device: Safari waits for it",
	);
	console.log(
		`✔ all ${everyPlayable.length} puzzles open offline after one visit, in ${seconds.toFixed(2)} s each`,
	);

	for (const p of [puzzle, ...(pictogram ? [pictogram] : [])]) {
		await page.goto(`${pages.origin}${BASE}/rompecabezas/${p.id}`);
		await untilCount(tiles, 16, `the board of #${p.id}`);
		await takeTip(page);
		await expectTips(page, 2, [clueText(p.groups[0])]);
		await solveAll(page, p);
		await page.getByRole("dialog").waitFor();
		await untilPlayed(page);
		await page.getByRole("dialog").getByText("Pistas usadas: 1").waitFor();
	}
	console.log("✔ words, pictograms, tips and the win sound work offline");

	// Unknown URLs, filters and links that never had a file behave as they do online.
	await page.goto(`${pages.origin}${BASE}/archivo?dificultad=media`);
	const expectMedium = (when: string) =>
		expectArchiveDays(page, byTier.medium, nextDay, when);
	await expectMedium("under medium offline");
	const last = archiveList(page).getByRole("link").last();
	await last.scrollIntoViewIfNeeded();
	const { y: before } = await boxOf(last);
	// The page hears of a scroll in the next frame.
	await sleep(300);
	await page.reload();
	await expectMedium("after a reload offline");
	const { y: after } = await boxOf(last);
	expect(
		Math.abs(before - after) <= 1,
		`a reload should keep the player's place in the archive, went from ${before} to ${after}`,
	);
	await page
		.locator("nav a.active")
		.getByText("Archivo", { exact: true })
		.waitFor();
	await page.goto(`${pages.origin}${BASE}/rompecabezas/${missingId}`);
	await page.getByText("Ese rompecabezas no existe").waitFor();
	await page.goto(`${pages.origin}${BASE}/nada/de/nada`);
	await page.getByText("Página no encontrada").waitFor();
	await page.goto(`${pages.origin}${BASE}/archivo/`);
	await page.getByRole("heading", { name: "Archivo" }).waitFor();
	await page.goto(`${pages.origin}${BASE}/privacidad`);
	await countSwitch(page).waitFor();
	console.log("✔ deep links and unknown puzzles work offline");
	await context.close();
	pages.close();
}

/** Without a network, a puzzle that was locked at the last visit opens at midnight, and the next launch starts on it. */
async function offlineMidnightJourney(browser: Browser) {
	const opening = puzzlesFor(lastDay)[0] as Puzzle;
	const { pages, context, open } = await phoneOn(browser, ROOT);
	await context.clock.setSystemTime(noonOf(lastDay - 1));
	const first = await open("/");
	await dailyHeading(first, todayId(lastDay - 1)).waitFor();
	await untilOffline(first);
	await first.close();
	pages.network = "down";

	await context.clock.setSystemTime(midnightOf(lastDay).getTime() - 4000);
	const page = await open(`/rompecabezas/${opening.id}`);
	await lockedNotice(page).waitFor();
	const loads = countLoads(page);
	await untilCount(
		page.getByLabel("Tablero").getByRole("button"),
		16,
		"the board that opens at midnight",
	);
	expect(loads.count === 0, "it should open without loading the page again");
	const home = await open("/");
	await dailyHeading(home, opening.id).waitFor();
	console.log("✔ a locked puzzle opens at midnight without a network");
	await context.close();
	pages.close();
}

/** A deploy shows up the next time the app is opened, at once, and everything saved is still there. */
async function deployJourney(browser: Browser) {
	const next = await buildDeploy("next");
	const { pages, context, open } = await phoneOn(browser, ROOT);
	const before = await open(`/rompecabezas/${puzzle.id}`);
	await untilOffline(before);
	await tapSound(before);
	await solveGroup(before, puzzle, yellow);
	await before.goto(`${pages.origin}${BASE}/rompecabezas/${other.id}`);
	await solveAll(before, other);
	await before.getByRole("dialog").waitFor();
	const saved = await saves(before);
	expect(
		"conexiones:stats" in saved && "conexiones:sound" in saved,
		"there should be stats and a sound setting to keep",
	);
	await before.close();

	pages.site = next.site;
	pages.log.length = 0;
	const page = await context.newPage();
	const loads = countLoads(page);
	await page.goto(`${pages.origin}${BASE}/`);
	await dailyHeading(page, next.puzzle.id).waitFor();
	// The page asks once more whether it is out of date; give a wrong answer time to show.
	await sleep(1000);
	expect(loads.count === 1, `one load should do, got ${loads.count}`);
	const now = await saves(page);
	for (const [key, value] of Object.entries(saved))
		expect(now[key] === value, `${key} should survive the update`);
	const fetched = pages.log.map(({ file }) => file);
	expect(
		!fetched.some(
			(file) => file.startsWith(HASHED_FOLDER) && existsSync(join(ROOT, file)),
		),
		`files that did not change should not be fetched, got ${fetched.join(", ")}`,
	);
	// One more puzzle changes the file of its month, and the libraries, the fonts and the other months stay.
	const months = fetched.filter((file) => file.includes("/puzzles-"));
	expect(
		months.length === 1 &&
			months[0]?.includes(`/puzzles-${monthOf(next.puzzle.date)}-`) &&
			!fetched.some((file) => /\/vendor-|\.woff2$/.test(file)),
		`a new puzzle should change only its month, got ${fetched.join(", ")}`,
	);
	const kilobytes = pages.log.reduce((sum, { bytes }) => sum + bytes, 0) / 1024;
	console.log(
		`✔ a new deploy shows on the next launch, progress kept (${Math.round(kilobytes)} KB)`,
	);
	await context.close();
	pages.close();
}

/**
 * An update that stops halfway, because the network goes away with some of its
 * files on the device, changes nothing: the old release goes on being played,
 * whole. The next launch with a network fetches the rest, and only the rest.
 * One more puzzle changes two files, the scripts' and its month's, so either
 * can be the one that is missing.
 */
async function halfUpdateJourney(browser: Browser) {
	const next = await buildDeploy("next");
	for (const missing of ["index", `puzzles-${monthOf(next.puzzle.date)}`])
		await stopUpdate(browser, next, missing);
	console.log(
		"✔ an update that stops halfway changes nothing, and the next launch ends it",
	);
}

async function stopUpdate(
	browser: Browser,
	next: Awaited<ReturnType<typeof buildDeploy>>,
	missing: string,
) {
	const { pages, context, open } = await phoneOn(browser, ROOT);
	const first = await open(`/rompecabezas/${puzzle.id}`);
	await untilOffline(first);
	await solveGroup(first, puzzle, yellow);
	await first.close();

	pages.site = next.site;
	pages.log.length = 0;
	const arrived = () =>
		pages.log
			.map(({ file }) => file)
			.filter((file) => file.startsWith(HASHED_FOLDER));
	pages.sticks = (file) => file.startsWith(`${HASHED_FOLDER}${missing}-`);
	pages.network = "stuck";
	const old = await open(`/rompecabezas/${puzzle.id}`);
	const tiles = old.getByLabel("Tablero").getByRole("button");
	await untilCount(tiles, 12, "the saved game, on the old release");
	for (let i = 0; i < 100 && arrived().length === 0; i++) await sleep(50);
	const half = arrived();
	expect(half.length > 0, `all but ${missing} should have arrived`);
	await old.close();
	pages.network = "down";
	const played = new Set<string>();
	context.on("requestfinished", (request) => {
		played.add(new URL(request.url()).pathname.slice(BASE.length + 1));
	});
	const offline = await open("/");
	await dailyHeading(offline, todayId(nextDay)).waitFor();
	await offline.goto(`${pages.origin}${BASE}/rompecabezas/${puzzle.id}`);
	await untilCount(
		offline.getByLabel("Tablero").getByRole("button"),
		12,
		"the saved game, offline",
	);
	const scripts = [...played].filter((file) => file.endsWith(".js"));
	const strange = scripts.filter((file) => !existsSync(join(ROOT, file)));
	expect(
		scripts.length > 1 && strange.length === 0,
		`the old release should run on its own files, got ${strange} of ${scripts}`,
	);
	await offline.close();

	pages.network = "up";
	pages.log.length = 0;
	const page = await open("/");
	await dailyHeading(page, next.puzzle.id).waitFor();
	const rest = arrived();
	expect(
		rest.length > 0 && !rest.some((file) => half.includes(file)),
		`only the rest should be fetched, got ${half} and then ${rest}`,
	);
	await context.close();
	pages.close();
}

/** A deploy never interrupts an open game: it goes on with its own files, and moves to the new ones when the player comes back to it with nothing selected. */
async function openGameJourney(browser: Browser) {
	const next = await buildDeploy("next");
	const { pages, context, open } = await phoneOn(browser, ROOT);
	await context.addInitScript(() => {
		// The blank page before the first one has no storage.
		if (!navigator.storage) return;
		const asked = { asked: 0 };
		Object.assign(window, { persistence: asked });
		StorageManager.prototype.persist = async () => {
			asked.asked += 1;
			return true;
		};
	});
	const timesAsked = () =>
		page.evaluate(
			() =>
				(window as unknown as { persistence: { asked: number } }).persistence
					.asked,
		);
	const page = await open(`/rompecabezas/${puzzle.id}`);
	await untilOffline(page);
	const loads = countLoads(page);
	expect((await timesAsked()) === 0, "nothing to keep yet, nothing to ask");
	const board = page.getByLabel("Tablero");
	const pick = (word: string) =>
		board.getByRole("button", { name: word, exact: true }).click();
	await solveGroup(page, puzzle, yellow);
	await takeTip(page);
	for (const word of [...green.words.slice(0, 3), blue.words[0]])
		await pick(word);
	await page.getByRole("button", { name: "Enviar" }).click();
	await mistakeDots(page, 3).waitFor();
	expect(
		(await timesAsked()) === 1,
		"the browser should be asked, once, to keep the saved games",
	);

	pages.site = next.site;
	await comeBack(page);
	await until(
		page,
		async () => (await caches.keys()).length === 3,
		"the new release to be ready beside the old one",
	);
	await sleep(500);
	expect(
		loads.count === 0 && (await pressed(board).count()) === 4,
		"a selection should hold the update back",
	);
	await solveGroup(page, puzzle, green);
	// A page of the old release that had not been opened yet, whose file is no longer online.
	await page.getByRole("link", { name: "Archivo" }).click();
	await page.getByRole("heading", { name: "Archivo" }).waitFor();
	await page.goBack();
	await untilCount(board.getByRole("button"), 8, "the game to go on");
	expect(loads.count === 0, "playing on should not reload the page");

	await comeBack(page);
	await untilLoads(loads, 1);
	await untilCount(board.getByRole("button"), 8, "the solved groups");
	await mistakeDots(page, 3).waitFor();
	await expectTips(page, 2, []);
	await sleep(500);
	await untilLoads(loads, 1);
	await page.getByRole("link", { name: "Hoy" }).click();
	await dailyHeading(page, next.puzzle.id).waitFor();
	console.log("✔ a game in progress goes on through an update");
	await context.close();
	pages.close();
}

/** With a network that does not answer, or takes its time with a new deploy, the game opens from the device and catches up later. */
async function slowNetworkJourney(browser: Browser) {
	const next = await buildDeploy("next");
	const { pages, context, open } = await phoneOn(browser, ROOT);
	const first = await open("/");
	await untilOffline(first);
	await first.close();

	const launch = async (what: string) => {
		const start = Date.now();
		const page = await open("/");
		await dailyHeading(page, todayId(nextDay)).waitFor();
		const seconds = (Date.now() - start) / 1000;
		expect(seconds < 5, `${what} should not hang the game: ${seconds} s`);
		return { page, seconds };
	};
	pages.network = "stuck";
	const silent = await launch("a network that never answers");
	await silent.page.close();
	pages.network = "up";

	pages.site = next.site;
	pages.sticks = (file) => file.startsWith(HASHED_FOLDER);
	pages.network = "stuck";
	const slow = await launch("a slow download");
	await untilCount(
		slow.page.getByLabel("Tablero").getByRole("button"),
		16,
		"the old release's board",
	);
	pages.network = "up";
	await dailyHeading(slow.page, next.puzzle.id).waitFor();
	console.log(
		`✔ a slow network does not hang the game (${silent.seconds.toFixed(1)} s), and the update comes in when it can`,
	);
	await context.close();
	pages.close();
}

/** A launch whose requests are lost, as when a phone leaves a Wi-Fi, does not hold up the next one: that one shows the new deploy. */
async function lostRequestJourney(browser: Browser) {
	const next = await buildDeploy("next");
	const { pages, context, open } = await phoneOn(browser, ROOT);
	const first = await open("/");
	await untilOffline(first);
	await first.close();

	pages.site = next.site;
	pages.network = "lost";
	const old = await open("/");
	await dailyHeading(old, todayId(nextDay)).waitFor();
	await old.close();
	pages.network = "up";
	const page = await open("/");
	await dailyHeading(page, next.puzzle.id).waitFor({ timeout: 2000 });
	console.log("✔ a launch on a dead connection does not hold up the next one");
	await context.close();
	pages.close();
}

/** A phone without room for a new deploy plays it from the network, and the copy it has without one. */
async function fullPhoneJourney(browser: Browser) {
	const next = await buildDeploy("next");
	const { pages, context, open } = await phoneOn(browser, ROOT);
	const first = await open("/");
	await untilOffline(first);
	const devtools = await context.newCDPSession(first);
	const { origin } = pages;
	const { usage } = await devtools.send("Storage.getUsageAndQuota", { origin });
	await devtools.send("Storage.overrideQuotaForOrigin", {
		origin,
		quotaSize: usage + 20_000,
	});

	pages.site = next.site;
	const page = await open("/");
	await dailyHeading(page, next.puzzle.id).waitFor();
	await page.goto(`${origin}${BASE}/archivo?mes=${monthOf(next.puzzle.date)}`);
	await page
		.getByRole("link", {
			name: new RegExp(`^Rompecabezas #${next.puzzle.id}(?!\\d)`),
		})
		.waitFor();
	pages.network = "down";
	const offline = await open("/");
	await dailyHeading(offline, todayId(nextDay)).waitFor();
	console.log("✔ a phone with no space left still gets the new deploy");
	await context.close();
	pages.close();
}

/** The worker that removes itself: no worker and no caches of ours are left, the saves are, and the site works online. */
async function retireJourney(browser: Browser) {
	const { site } = await buildDeploy("retired");
	const { pages, context, open } = await phoneOn(browser, ROOT);
	const before = await open(`/rompecabezas/${puzzle.id}`);
	await untilOffline(before);
	await solveGroup(before, puzzle, yellow);
	await before.evaluate(() => caches.open("another-site"));
	await before.close();

	pages.site = site;
	const page = await open(`/rompecabezas/${puzzle.id}`);
	await until(
		page,
		async () =>
			(await caches.keys()).join() === "another-site" &&
			(await navigator.serviceWorker.getRegistrations()).length === 0,
		"the worker and our caches, and nothing else, to go",
	);
	await page.reload();
	await untilCount(
		page.getByLabel("Tablero").getByRole("button"),
		12,
		"the saved game, without a worker",
	);
	expect(
		await page.evaluate(() => navigator.serviceWorker.controller === null),
		"no worker should be left",
	);
	console.log("✔ the service worker can be retired");
	await context.close();
	pages.close();
}
