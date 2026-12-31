// Who opens the site: the browser and its contexts, a phone with offline play, what they keep, and what breaks for them.

import type { Browser, BrowserContext, Locator, Page } from "playwright";
import { BASE, type PagesServer, servePages } from "../../pages-server.ts";
import { openBrowser } from "../../silent-browser.ts";
import {
	expect,
	ORIGIN,
	PHONE,
	ROOT,
	sleep,
	until,
	watched,
} from "./basics.ts";
import { recordHeard } from "./focus.ts";
import { recordAudio } from "./game.ts";
import { lastDay, nextDay, noonOf } from "./puzzles.ts";

/** What a page says without its month's file. */
export const LOST_TITLE = "No pudimos cargar el rompecabezas";
export const LOST_ADVICE =
	"Revisa tu conexión a internet e inténtalo de nuevo. Lo que ya jugaste sigue guardado.";
const MAIN_SCRIPT = /\/assets\/index-[^/]*\.js$/;
/** The contexts of the `metrics` part, which are where the site is published. Any other that tries to count fails its journey. */
export const published = new Set<BrowserContext>();

export const isCount = (url: string) =>
	new URL(url).hostname.endsWith("goatcounter.com");

/** The browser that every journey gets. The runner opens it. */
export let browser: Browser;
/** The browser of somebody who has never been here, which few journeys want: the tutorial opens over the board. */
export let newVisitor: Browser["newContext"];

export async function openChromium() {
	browser = await openBrowser("chromium", {
		// As strict as a phone: no audio until the player taps.
		args: ["--autoplay-policy=user-gesture-required"],
	});
	// Each journey sees the site without any saved game, at noon of the last day with a puzzle, when all of
	// them are open. The `offline` part lets the service worker in.
	newVisitor = visitorsOf(browser);
	browser.newContext = async (options) => {
		const context = await newVisitor(options);
		await context.addInitScript(() => {
			// A blank page has no storage.
			if (origin === "null") return;
			for (const key of ["conexiones:tutorial", "conexiones:tutorial:kids"])
				localStorage.setItem(key, "true");
		});
		return context;
	};
}

export function visitorsOf(browser: Browser): Browser["newContext"] {
	const newContext = browser.newContext.bind(browser);
	return async (options) => {
		const context = await newContext({ serviceWorkers: "block", ...options });
		await context.clock.setSystemTime(noonOf(lastDay));
		context.on("request", (request) => {
			expect(
				published.has(context) || !isCount(request.url()),
				`only the published site should count, got ${request.url()} from ${ORIGIN}`,
			);
		});
		return context;
	};
}

/** The page goes out of view and back, as when the player switches apps. */
export async function comeBack(page: Page) {
	await setVisibility(page, "hidden");
	await setVisibility(page, "visible");
}

export async function setVisibility(
	page: Page,
	value: DocumentVisibilityState,
) {
	await page.evaluate((value) => {
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value,
		});
		document.dispatchEvent(new Event("visibilitychange"));
	}, value);
}

/** A phone with the service worker allowed, on a site of its own, on the first day that only the next deploy has a puzzle for. */
export async function phoneOn(
	browser: Browser,
	site: string,
	newPhone: Browser["newContext"] = browser.newContext,
): Promise<{
	pages: PagesServer;
	context: BrowserContext;
	open: (path: string) => Promise<Page>;
}> {
	const pages = await servePages(site, 0);
	const context = await newPhone({
		viewport: PHONE,
		deviceScaleFactor: 2,
		reducedMotion: "reduce",
		serviceWorkers: "allow",
	});
	await context.clock.setSystemTime(noonOf(nextDay));
	await context.addInitScript(recordAudio);
	context.on("weberror", (error) => {
		throw error.error();
	});
	return {
		pages,
		context,
		open: async (path) => {
			const page = await context.newPage();
			await page.goto(`${pages.origin}${BASE}${path}`);
			return page;
		},
	};
}

/** Waits until the worker has a whole release and has taken the page over. */
export function untilOffline(page: Page): Promise<void> {
	return until(
		page,
		() => navigator.serviceWorker.controller !== null,
		"the service worker to be ready",
	);
}

/** Counts the times a page loads from now on. */
export function countLoads(page: Page): { count: number } {
	const loads = { count: 0 };
	page.on("domcontentloaded", () => {
		loads.count += 1;
	});
	return loads;
}

export async function untilLoads(loads: { count: number }, expected: number) {
	for (let i = 0; i < 100 && loads.count < expected; i++) await sleep(50);
	expect(
		loads.count === expected,
		`the page should have loaded ${expected} time(s), got ${loads.count}`,
	);
}

/** Everything the game keeps on the device. */
export function saves(page: Page): Promise<Record<string, string>> {
	return page.evaluate(() => ({ ...localStorage }));
}

/** A phone without offline play, on a server of its own, at some time of some day. */
export async function visitorOn(
	browser: Browser,
	at: Date,
	{
		site = ROOT,
		saved = [] as [string, string][],
		dark = false,
		runs = false,
	} = {},
) {
	const pages = await servePages(site, 0);
	const context = await browser.newContext({
		viewport: PHONE,
		deviceScaleFactor: 2,
		reducedMotion: "reduce",
		colorScheme: dark ? "dark" : "light",
	});
	await context.addInitScript(recordHeard);
	await context.addInitScript((entries) => {
		for (const [key, value] of entries)
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
	}, saved);
	const page = watched(await context.newPage());
	if (runs) await page.clock.install({ time: at });
	else await page.clock.setFixedTime(at);
	return {
		pages,
		page,
		open: (path: string) => page.goto(`${pages.origin}${BASE}${path}`),
		close: async () => {
			await context.close();
			pages.close();
		},
	};
}

/**
 * Makes the site's own code throw wherever it would show one of these texts, so
 * that any part of the real build can break, until `mend`. A name with a dot is
 * a method that is not there when it is called.
 */
export async function breakAt(page: Page, texts: readonly string[]) {
	await page.route(MAIN_SCRIPT, async (route) => {
		const response = await route.fetch();
		let body = await response.text();
		for (const text of texts) {
			const before = body;
			if (text.startsWith(".")) body = body.replaceAll(`${text}(`, ".broken(");
			else
				for (const quote of ["`", '"', "'"])
					body = body.replaceAll(
						`${quote}${text}${quote}`,
						`(()=>{if(window.name!=="mended")throw Error("broken");return "${text}"})()`,
					);
			expect(body !== before, `the code should have ${text} to break at`);
		}
		await route.fulfill({ response, body });
	});
}

/** What says over the page that something went wrong on it. */
export function troubleNotice(page: Page): Locator {
	return page.getByRole("alertdialog", { name: "Algo salió mal" });
}
