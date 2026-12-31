import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { Browser, Locator, Page } from "playwright";
import type { Puzzle } from "../../src/data/schema.ts";
import { monthOf, nextMonth } from "../../src/game/calendar.ts";
import { dateOf, dayOf } from "../../src/game/daily.ts";
import { BASE, type PagesServer } from "../pages-server.ts";
import { openBrowser } from "../silent-browser.ts";
import {
	boxOf,
	EVIDENCE_DIR,
	expect,
	PHONE,
	ROOT,
	settle,
	sleep,
	untilCount,
} from "./shared/basics.ts";
import {
	archiveList,
	calendarDay,
	dailyHeading,
	inMonth,
} from "./shared/calendar-and-archive.ts";
import {
	expectHeard,
	heardNow,
	ringNow,
	untilFocusOn,
} from "./shared/focus.ts";
import { mistakeDots } from "./shared/game.ts";
import { countSwitch, expectSwitch } from "./shared/menu-and-tutorial.ts";
import {
	type ArchiveState,
	kidsPuzzles,
	lastDay,
	midnightOf,
	monthEnd,
	monthFileOf,
	noonOf,
	pathOf,
	playable,
	puzzle,
	puzzlesFor,
	savedGame,
} from "./shared/puzzles.ts";
import { earlierSite, kidsHeading } from "./shared/sites.ts";
import {
	countLoads,
	LOST_ADVICE,
	LOST_TITLE,
	untilLoads,
	visitorOn,
	visitorsOf,
} from "./shared/visitors.ts";

/** What `pnpm smoke months` runs, in this order. */
export const JOURNEYS = [
	ownMonthJourney,
	monthLostJourney,
	monthRemovedJourney,
	monthEndJourney,
	slowMonthJourney,
	stillRowsJourney,
];

/** The puzzle files that a page has asked for, in order and as often as it did: `puzzles-2026-12`. */
function askedMonths(pages: PagesServer): string[] {
	return pages.log.flatMap(
		({ file }) => file.match(/\/((?:puzzles|kids)-\d{4}-\d{2})-/)?.[1] ?? [],
	);
}

/** A page asks for the puzzles of its own month, once and before its scripts are here, and for no other's. WebKit asks a second time for what a preload link has brought. */
async function ownMonthJourney(browser: Browser) {
	const [first, last] = [playable, kidsPuzzles].map((all) => {
		const byDate = [...all].sort((a, b) => a.date.localeCompare(b.date));
		return [byDate[0], byDate.at(-1)] as [Puzzle, Puzzle];
	}) as [[Puzzle, Puzzle], [Puzzle, Puzzle]];
	const today = dayOf(`${monthOf(last[1].date)}-15`);
	const of = ([, p]: [Puzzle, Puzzle]) => monthFileOf(p);
	const visits: { path: string; file: string; built?: boolean }[] = [
		{ path: "/", file: of(first), built: true },
		{ path: "/archivo", file: of(first), built: true },
		{ path: "/ninos", file: of(last), built: true },
		{ path: "/ninos/dias", file: of(last), built: true },
		// An older one, one that is still locked, and one from the page built for no URL in particular.
		...[...first, ...last].map((p) => ({
			path: pathOf(p),
			file: monthFileOf(p),
			built: true,
		})),
		{ path: `${pathOf(first[0])}?spa`, file: monthFileOf(first[0]) },
	];
	const visit = async (
		browser: Browser,
		late: RegExp,
		{ path, file, built }: (typeof visits)[number],
	) => {
		const { pages, page, open, close } = await visitorOn(
			browser,
			noonOf(today),
		);
		if (built) {
			pages.sticks = (file) => late.test(file);
			pages.network = "stuck";
			await page.goto(`${pages.origin}${BASE}${path}`, {
				waitUntil: "commit",
			});
			for (let i = 0; i < 100 && askedMonths(pages).length === 0; i++)
				await sleep(50);
			expect(
				askedMonths(pages).join() === file,
				`${path} should ask for ${file} before its scripts, got ${askedMonths(pages)}`,
			);
			pages.network = "up";
		} else await open(path);
		await page
			.locator("main")
			.getByRole("heading", { level: 1 })
			.and(page.locator(":not(.sr-only)"))
			.waitFor();
		await sleep(500);
		expect(
			askedMonths(pages).join() === file,
			`${path} should ask for ${file} and nothing else, got ${askedMonths(pages)}`,
		);
		await close();
	};
	/** `late` are the files that a page does not wait for before it asks. */
	const visitAll = async (browser: Browser, late: RegExp) => {
		const queue = [...visits];
		await Promise.all(
			Array.from({ length: 4 }, async () => {
				for (let at = queue.shift(); at; at = queue.shift())
					await visit(browser, late, at);
			}),
		);
	};
	await visitAll(browser, /\.(js|css)$/);
	const safari = await openBrowser("webkit");
	safari.newContext = visitorsOf(safari);
	// There even an async script waits for the stylesheet. Without that the board was no sooner.
	await visitAll(safari, /\.js$/);
	const version = safari.version();
	await safari.close();

	// The page about privacy has no puzzles: it asks for none, and is whole when none can come.
	const { page, open, close } = await visitorOn(browser, noonOf(today));
	const asked: string[] = [];
	await page.route(/\/(puzzles|kids)-[^/]*\.json$/, (route) => {
		asked.push(route.request().url());
		return route.abort();
	});
	await open("/privacidad");
	await countSwitch(page).waitFor();
	await expectSwitch(page, true, "without any puzzles");
	await countSwitch(page).click();
	await expectSwitch(page, false, "after a tap, without any puzzles");
	await sleep(500);
	expect(
		asked.length === 0 && (await page.getByText(LOST_TITLE).count()) === 0,
		`the page about privacy should ask for no puzzles, got ${asked}`,
	);
	// The same count sees the home page ask.
	await open("/");
	await page.getByText(LOST_TITLE).first().waitFor();
	expect(asked.length > 0, "the test should see a page ask for its month");
	await close();
	console.log(
		`✔ ${visits.length} pages ask for the puzzles of their own month, once, before their scripts are here, and for no others, also in Safari's engine (WebKit ${version}), and the page about privacy for none`,
	);
}

/** Without its month's file a page says so, in words and aloud, and never shows an empty board. `Reintentar` brings the game back, with everything saved. */
async function monthLostJourney(browser: Browser) {
	const kids = kidsPuzzles[0] as Puzzle;
	const visits: [path: string, p: Puzzle][] = [
		["/", puzzlesFor(lastDay)[0] as Puzzle],
		[pathOf(puzzle), puzzle],
		[pathOf(kids), kids],
	];
	const shots: string[] = [];
	const visit = async ([path, p]: [string, Puzzle], i: number) => {
		const dark = i === 1;
		const { page, open, close } = await visitorOn(browser, noonOf(lastDay), {
			saved: savedGame(p, "playing"),
			dark,
		});
		const months = /\/(puzzles|kids)-[^/]*\.json$/;
		await page.route(months, (route) => route.abort());
		const loads = countLoads(page);
		await open(path);
		const heading = page.getByRole("heading", { level: 1 });
		await heading.getByText(LOST_TITLE).waitFor();
		await expectHeard(page, [LOST_TITLE + LOST_ADVICE], `without ${path}`);
		expect(
			(await page.getByLabel("Tablero").count()) === 0 &&
				(await page.locator("[data-word]").count()) === 0,
			"there should be no board without its words",
		);
		const shot = join(EVIDENCE_DIR, `month-lost${dark ? "-dark" : ""}.png`);
		if (i < 2) {
			await page.screenshot({
				path: shot,
				clip: { x: 0, y: 0, width: PHONE.width, height: 420 },
			});
			shots.push(shot);
		}

		const again = page.getByRole("button", { name: "Reintentar" });
		for (
			let i = 0;
			i < 12 && !(await again.evaluate((el) => el === document.activeElement));
			i++
		)
			await page.keyboard.press("Tab");
		await untilFocusOn(again, "after a few Tabs");
		expect((await ringNow(page)) === "ours", "the button should have the ring");
		await page.keyboard.press("Enter");
		await expectHeard(
			page,
			[`${LOST_TITLE}Todavía no se puede. ${LOST_ADVICE}`],
			"when it fails again",
		);
		await untilFocusOn(again, "when it fails again");
		expect(loads.count === 1, `nothing newer, no reload, got ${loads.count}`);

		await page.unroute(months);
		await page.keyboard.press("Enter");
		await untilCount(
			page.getByLabel("Tablero").getByRole("button"),
			16,
			"the board, once its month is here",
		);
		await untilFocusOn(heading, "on the puzzle that arrived");
		await mistakeDots(page, 3).waitFor();
		await close();
	};
	await Promise.all(visits.map(visit));
	console.log(
		`✔ a page without its month says so, and Reintentar brings the saved game (${shots.sort().join(", ")})`,
	);
}

/** An open page whose month a later deploy has removed loads again, once, and shows the puzzle that was asked for. */
async function monthRemovedJourney(browser: Browser) {
	const old = playable.find(
		(p) => monthOf(p.date) !== monthOf(dateOf(lastDay)),
	);
	if (!old) {
		console.log("· every puzzle is in one month; not exercised");
		return;
	}
	const site = await earlierSite(monthFileOf(old));
	const { pages, page, open, close } = await visitorOn(
		browser,
		noonOf(lastDay),
		{ site },
	);
	const loads = countLoads(page);
	// The deploy comes after the page, and before its month.
	pages.sticks = (file) => file.endsWith("-earlier0.json");
	pages.network = "stuck";
	await open(`/archivo?mes=${monthOf(old.date)}`);
	pages.site = ROOT;
	pages.network = "up";
	const row = page.getByRole("link", {
		name: new RegExp(`^Rompecabezas #${old.id}(?!\\d)`),
	});
	await row.click();
	await untilCount(
		page.getByLabel("Tablero").getByRole("button"),
		16,
		"the board from the new deploy",
	);
	await sleep(500);
	expect(loads.count === 2, `one reload by itself, got ${loads.count - 1}`);
	expect(
		pages.log.some(
			({ file, status }) => file.endsWith("-earlier0.json") && status === 404,
		),
		"the month of the old page should be gone from the site",
	);
	expect(
		new URL(page.url()).pathname.replace(/\/$/, "") === BASE + pathOf(old),
		`it should stay on the puzzle, got ${page.url()}`,
	);
	await close();

	// When the reload brings the same page back, because the browser had kept it, another one would too.
	const stale = await visitorOn(browser, noonOf(lastDay), { site });
	await stale.page.route(/\/puzzles-[^/]*\.json$/, (route) => route.abort());
	await stale.page.route("**/release.json", (route) =>
		route.fulfill({ json: { files: {} } }),
	);
	const again = countLoads(stale.page);
	await stale.open(pathOf(old));
	await untilLoads(again, 2);
	await stale.page.getByRole("button", { name: "Reintentar" }).click();
	await stale.page.getByText("Todavía no se puede.").waitFor();
	await sleep(300);
	expect(again.count === 2, `one reload at most, got ${again.count - 1}`);
	await stale.close();

	// Servers that do not agree yet answer now with one version, now with the other, and neither has the month.
	const torn = await visitorOn(browser, noonOf(lastDay), { site });
	await torn.page.route(/\/puzzles-[^/]*\.json$/, (route) => route.abort());
	await torn.page.route("**/release.json", (route) =>
		route.fulfill({ json: { files: {} } }),
	);
	const turns = countLoads(torn.page);
	torn.page.on("domcontentloaded", () => {
		torn.pages.site = torn.pages.site === site ? ROOT : site;
	});
	// The shell, because the browser keeps the page of a puzzle for a while.
	await torn.open(`${pathOf(old)}?spa`);
	await torn.page.getByRole("button", { name: "Reintentar" }).waitFor();
	await sleep(500);
	expect(
		turns.count === 3,
		`one reload for each of two versions, got ${turns.count - 1}`,
	);
	await torn.close();
	await rm(site, { recursive: true, force: true });
	console.log(
		"✔ a page whose month is gone from the site loads the new version, once",
	);
}

/** On the last evening of a month, a page has the next one's puzzles before midnight: they open even without a network. */
async function monthEndJourney(browser: Browser) {
	const end = monthEnd();
	if (end === undefined) {
		console.log("· no month of puzzles follows another; not exercised");
		return;
	}
	const [date, next] = [dateOf(end), dateOf(end + 1)];
	const opening = puzzlesFor(end + 1)[0] as Puzzle;
	const kids = kidsPuzzles.find((p) => p.date === next) as Puzzle;
	const board = (page: Page) =>
		untilCount(
			page.getByLabel("Tablero").getByRole("button"),
			16,
			"a board of the new month",
		);
	const play = async (page: Page, heading: Locator) => {
		await page.getByLabel("Tablero").getByRole("button").first().click();
		await page.getByRole("button", { name: "Jugar" }).click();
		await heading.waitFor();
		await board(page);
		await untilFocusOn(page.locator("main h1"), "on the new month's puzzle");
	};
	const visits: [string, Puzzle, (page: Page) => Promise<void>][] = [
		["/", opening, (page) => play(page, dailyHeading(page, opening.id))],
		["/ninos", kids, (page) => play(page, kidsHeading(page, kids, true))],
		[pathOf(opening), opening, board],
		[pathOf(kids), kids, board],
	];
	await Promise.all(
		visits.map(async ([path, p, then]) => {
			const { pages, page, open, close } = await visitorOn(
				browser,
				new Date(midnightOf(end + 1).getTime() - 5000),
				{ runs: true },
			);
			await open(path);
			const loads = countLoads(page);
			const file = monthFileOf(p);
			for (let i = 0; i < 60 && !askedMonths(pages).includes(file); i++)
				await sleep(50);
			expect(
				askedMonths(pages).at(-1) === file,
				`${path} should ask for ${file} the evening before, got ${askedMonths(pages)}`,
			);
			await sleep(200);
			pages.network = "down";
			await then(page);
			expect(loads.count === 0, `${path} should not load again`);
			await close();
		}),
	);
	console.log(
		`✔ on the last evening of a month (${date}) the next one's puzzles are here before midnight`,
	);
}

/** While the results or the puzzle of another month are on their way, the calendar and the archive are there to use, and the focus stays or goes where it should. */
async function slowMonthJourney(browser: Browser) {
	const visit = async (section: "archive" | "kids") => {
		const all = section === "kids" ? kidsPuzzles : playable;
		const month = monthOf(dateOf(lastDay));
		const early = all.filter((p) => monthOf(p.date) === nextMonth(month, -1));
		const [won, untouched] = early;
		const latest = all.find((p) => monthOf(p.date) === month);
		if (!won || !untouched || !latest) return false;
		const path = section === "kids" ? "/ninos/dias" : "/archivo";
		const saved = [...savedGame(won, "won"), ...savedGame(latest, "lost")];
		const day = (page: Page) => calendarDay(page, won.date).getByRole("link");
		const nameHas = async (page: Page, text: string) => {
			for (let i = 0; i < 100; i++) {
				const name = await day(page).getAttribute("aria-label");
				if (name?.toLowerCase().includes(text.toLowerCase())) return;
				await sleep(50);
			}
			throw new Error(`✖ the day should say "${text}" in ${path}`);
		};
		const back = (page: Page) =>
			page.getByRole("button", { name: "Mes anterior" });
		const slow = await visitorOn(browser, noonOf(lastDay), { saved });
		const { pages, page } = slow;
		pages.sticks = (file) => file.includes(`/${monthFileOf(won)}-`);
		pages.network = "stuck";
		await slow.open(path);
		// With the arrows, over the edge of the month, and with its buttons.
		const edge = dayOf(`${month}-01`);
		const square = (day: number) =>
			page.locator(`[data-date="${dateOf(day)}"]`);
		await square(edge).focus();
		await page.keyboard.press("ArrowLeft");
		await nameHas(page, "Por cargar");
		await untilFocusOn(square(edge - 1), "in a month that is on its way");
		await page.keyboard.press("ArrowRight");
		await untilFocusOn(square(edge), "back in the month that is here");
		await back(page).focus();
		await page.keyboard.press("Enter");
		await nameHas(page, "Por cargar");
		if (section === "archive")
			await page
				.getByRole("link", { name: new RegExp(`#${won.id}(?!\\d)`) })
				.getByText("Por cargar")
				.waitFor();
		await untilFocusOn(back(page), "while the month's results are coming");
		await day(page).focus();
		pages.network = "up";
		await nameHas(page, "Resuelto");
		await untilFocusOn(day(page), "when the results have come");
		await slow.close();

		if (section === "archive") {
			// Nor does a reload cost the player's place, before the results are here or after.
			const left = await visitorOn(browser, noonOf(lastDay), { saved });
			await left.open(`${path}?spa&mes=${monthOf(won.date)}`);
			await nameHas(left.page, "Resuelto");
			const last = archiveList(left.page).getByRole("link").last();
			await last.scrollIntoViewIfNeeded();
			const { y } = await boxOf(last);
			// The page hears of a scroll in the next frame.
			await sleep(300);
			left.pages.sticks = pages.sticks;
			left.pages.network = "stuck";
			await left.page.route(new RegExp(`/${monthFileOf(won)}-`), (route) =>
				// Not from the browser's cache.
				route.continue(),
			);
			await left.page.reload();
			const expectPlace = async (when: string) => {
				await sleep(200);
				const after = (await boxOf(last)).y;
				expect(
					y < PHONE.height && Math.abs(after - y) <= 1,
					`a reload should keep the place in the archive ${when}, went from ${y} to ${after}`,
				);
			};
			await nameHas(left.page, "Por cargar");
			await expectPlace("while the results are coming");
			left.pages.network = "up";
			await nameHas(left.page, "Resuelto");
			await expectPlace("when the results have come");
			await left.close();
		}

		// A connection that hangs keeps back the results and nothing else, for as long as it takes to give up.
		const hung = await visitorOn(browser, noonOf(lastDay), {
			saved,
			runs: true,
		});
		hung.pages.sticks = (file) => file.includes(`/${monthFileOf(latest)}-`);
		hung.pages.network = "lost";
		await hung.open(path);
		const its = calendarDay(hung.page, latest.date).getByRole("link");
		await its.and(hung.page.getByLabel(/por cargar/i)).waitFor();
		if (section === "archive") {
			await archiveList(hung.page)
				.getByRole("link", { name: new RegExp(`#${latest.id}(?!\\d)`) })
				.getByText("Por cargar")
				.waitFor();
			await hung.page.getByRole("button", { name: "Todos" }).focus();
		} else await its.focus();
		const held = await hung.page.evaluateHandle(() => document.activeElement);
		const sorry = hung.page.getByText(
			"No pudimos cargar los resultados de este mes",
		);
		expect((await sorry.count()) === 0, "it should not give up at once");
		await hung.page.clock.fastForward(31_000);
		await sorry.waitFor();
		expect(
			await held.evaluate((el) => el === document.activeElement),
			`the focus should stay in ${path} when a hung connection is given up`,
		);
		await hung.close();

		// A link to a puzzle of that month opens after a second at most, and says what it waits for.
		const late = await visitorOn(browser, noonOf(lastDay));
		late.pages.sticks = pages.sticks;
		late.pages.network = "stuck";
		await late.open(`${path}?mes=${monthOf(untouched.date)}`);
		await calendarDay(late.page, untouched.date).getByRole("link").focus();
		await late.page.keyboard.press("Enter");
		const heading = late.page.locator("main h1");
		await heading.getByText("Cargando el rompecabezas").waitFor();
		await untilFocusOn(heading, "while the puzzle is coming");
		late.pages.network = "up";
		await untilCount(
			late.page.getByLabel("Tablero").getByRole("button"),
			16,
			"the board that took its time",
		);
		await untilFocusOn(heading, "on the puzzle that took its time");
		await late.close();

		const lost = await visitorOn(browser, noonOf(lastDay), { saved });
		await lost.page.route(new RegExp(`/${monthFileOf(won)}-`), (route) =>
			route.abort(),
		);
		await lost.open(path);
		await heardNow(lost.page);
		await back(lost.page).focus();
		await lost.page.keyboard.press("Enter");
		await lost.page
			.getByText("No pudimos cargar los resultados de este mes")
			.waitFor();
		await untilFocusOn(back(lost.page), "when the results do not come");
		await nameHas(lost.page, "Por cargar");
		const again = lost.page.getByRole("button", { name: "Reintentar" });
		await again.scrollIntoViewIfNeeded();
		if (section === "archive")
			await lost.page.screenshot({
				path: join(EVIDENCE_DIR, "results-lost.png"),
			});
		await lost.page.unroute(new RegExp(`/${monthFileOf(won)}-`));
		await again.focus();
		await settle(lost.page);
		const place = await lost.page.evaluate(() => scrollY);
		await lost.page.keyboard.press("Enter");
		await nameHas(lost.page, "Resuelto");
		await again.waitFor({ state: "detached" });
		await untilFocusOn(
			lost.page.locator(
				section === "archive" ? 'main ol a[tabindex="0"]' : "main h1",
			),
			"when the results came after all",
		);
		expect(
			(await ringNow(lost.page)) === "ours",
			`the focus should show in ${path} when the results came after all`,
		);
		const now = await lost.page.evaluate(() => scrollY);
		expect(
			now === place,
			`${path} should stay in its place when they came, went from ${place} to ${now}`,
		);
		await lost.close();
		return true;
	};
	const done = await Promise.all([visit("archive"), visit("kids")]);
	console.log(
		done.every(Boolean)
			? "✔ the calendar and the archive can be used while a month is on its way, and keep the focus"
			: "· no month before the last one has puzzles; not exercised",
	);
}

/** On a narrow screen or with large letters, no row of the archive moves when the month's results arrive, nor when they do not: a finger may be on its way to one. */
async function stillRowsJourney(browser: Browser) {
	const month = monthOf(dateOf(lastDay));
	const STATES = ["won", "lost", "playing", "none"] as const;
	const saved = inMonth(playable, month).flatMap((p, i) =>
		savedGame(p, STATES[i % STATES.length] as ArchiveState),
	);
	const visit = async (width: number, letters: number) => {
		const { page, open, close } = await visitorOn(browser, noonOf(lastDay), {
			saved,
		});
		await page.setViewportSize({ width, height: PHONE.height });
		await page.addInitScript((letters) => {
			addEventListener("DOMContentLoaded", () => {
				document.documentElement.style.fontSize = `${letters}px`;
			});
		}, letters);
		const files = /\/puzzles-[^/]*\.json$/;
		let answer = () => {};
		const answered = new Promise<void>((resolve) => {
			answer = resolve;
		});
		await page.route(files, async (route) => {
			await answered;
			await route.abort();
		});
		await open("/archivo");
		const rows = archiveList(page).getByRole("link");
		const waiting = rows.getByText("Por cargar");
		await waiting.first().waitFor();
		await settle(page);
		const tops = () =>
			rows.evaluateAll((all) =>
				all.map((el) => Math.round(el.getBoundingClientRect().top + scrollY)),
			);
		const before = await tops();
		const expectStill = async (when: string) => {
			await settle(page);
			const after = await tops();
			const most = Math.max(
				...after.map((top, i) => Math.abs(top - (before[i] ?? 0))),
			);
			expect(
				after.length === before.length && most <= 1,
				`at ${width}px with letters of ${letters}px no row should move ${when}, one moved by ${most}`,
			);
		};
		answer();
		const again = page.getByRole("button", { name: "Reintentar" });
		await again.waitFor();
		await expectStill("when the results do not arrive");
		await page.unroute(files);
		await again.click();
		await untilCount(waiting, 0, "the results on their way");
		await again.waitFor({ state: "detached" });
		await expectStill("when they do");
		// After a tap the arrows scroll the page from where it is: no row has the focus.
		await untilFocusOn(page.locator("main h1"), "after a tap on `Reintentar`");
		expect((await ringNow(page)) === "none", "a tap should show no ring");
		await close();
	};
	const letters = [16, 20, 24];
	await Promise.all(
		[300, 320, 340, 360, 390, 430].map(async (width) => {
			for (const size of letters) await visit(width, size);
		}),
	);
	console.log(
		"✔ no row of the archive moves when a month's results arrive or fail, from 300 to 430 px and with letters up to 150 %",
	);
}
