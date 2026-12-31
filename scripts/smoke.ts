// End-to-end smoke test against the production build, served the way GitHub
// Pages serves it: files under /conexiones/, 404.html for unknown paths.
// Usage: pnpm build && pnpm smoke [part ...]   (needs `pnpm exec playwright install chromium-headless-shell` once)
// `--list` prints the parts as JSON instead: CI runs each in a job of its own.
// Whatever fails is logged without spoilers, since CI logs are public.
// Screenshots land in EVIDENCE_DIR (default .context/tmp). Set VIDEO_DIR to also
// record a short clip of a solve and a shuffle as WebM.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
	cp,
	mkdir,
	readdir,
	readFile,
	rename,
	rm,
	writeFile,
} from "node:fs/promises";
import { delimiter, join } from "node:path";
import axe from "axe-core";
import type { Browser, BrowserContext, Locator, Page } from "playwright";
import {
	BOUNCE_TOTAL_MS,
	LOSS_END_SCREEN_MS,
	MOTION,
	TIP_GUARD_MS,
} from "../src/components/motion.ts";
import { DEMOS } from "../src/data/demos.ts";
import { type PuzzleFile, puzzleSchema } from "../src/data/puzzleFile.ts";
import {
	ARCHIVE_FILTERS,
	type ArchiveFilter,
	DIFFICULTY_TIERS,
	type DifficultyTier,
	FILTER_SLUGS,
	filenameForId,
	type Group,
	isKids,
	type PictogramPuzzle,
	type Puzzle,
	pictogramLabels,
	playablePuzzles,
	puzzleType,
	TIER_NAMES,
} from "../src/data/schema.ts";
import { THEMES, type ThemeId, themeOfDay } from "../src/data/themes.ts";
import {
	dayName,
	longDayName,
	type Month,
	monthName,
	monthOf,
	nextMonth,
} from "../src/game/calendar.ts";
import {
	currentDate,
	dateOf,
	dayOf,
	isOpen,
	puzzlesOn,
} from "../src/game/daily.ts";
import { pictogramPuzzle, testPuzzle } from "../src/game/fixtures.ts";
import { LIVE_GAMES, LIVE_REST } from "../src/game/liveSaves.ts";
import { tipPair } from "../src/game/tips.ts";
import { HASHED_FOLDER } from "../src/offline/releases.ts";
import { BASE, HOST, type PagesServer, servePages } from "./pages-server.ts";
import { PUZZLES_DIR, puzzleFileNames } from "./puzzle-files.ts";
import { closeBrowsers, openBrowser, openContexts } from "./silent-browser.ts";
import { spoilerFilter } from "./spoilers.ts";
import { inTime, TimeLimitError, withTimeLimit } from "./time-limit.ts";

const ROOT = join(import.meta.dirname, "..", "dist", "client");
const PORT = Number(process.env.PORT ?? 4173);
const ORIGIN = `http://${HOST}:${PORT}`;
const EVIDENCE_DIR =
	process.env.EVIDENCE_DIR ??
	join(import.meta.dirname, "..", ".context", "tmp");
const VIDEO_DIR = process.env.VIDEO_DIR;
/** What a page says without its month's file. */
const LOST_TITLE = "No pudimos cargar el rompecabezas";
const LOST_ADVICE =
	"Revisa tu conexión a internet e inténtalo de nuevo. Lo que ya jugaste sigue guardado.";
/** The texts of the page that takes a broken one's place, as a screen reader says them. */
const SAFE = " Lo que ya jugaste sigue guardado.";
const BROKEN = `No es culpa tuya. Vuelve a cargar la página para seguir jugando.${SAFE}`;
const KIDS_BROKEN = `No hiciste nada malo. Toca el botón para cargar la página otra vez.${SAFE}`;
const BROKEN_AGAIN = `Prueba más tarde, o juega otro rompecabezas.${SAFE}`;
const MAIN_SCRIPT = /\/assets\/index-[^/]*\.js$/;
const PHONE = { width: 390, height: 844 };
/** Phones on which a lost board, its groups and `Ver resultado`, has to be in view whole: some with the browser's bars open. */
const LOSS_SCREENS = [
	{ width: 320, height: 568 },
	{ width: 375, height: 548 },
	{ width: 390, height: 664 },
	PHONE,
	{ width: 430, height: 740 },
];
/** For one journey. On GitHub the slowest take about a minute, and those that try every puzzle grow with them; the job ends after 10. */
const JOURNEY_LIMIT_MS = 4 * 60_000;
/** Much longer than any wait: an end screen that has not opened by then never will. */
const FOR_EVER = 5 * LOSS_END_SCREEN_MS;

function expect(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(`✖ ${message}`);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls the page until `predicate` holds. Works while the page's fake clock is paused. */
async function until(
	page: Page,
	predicate: (arg: string) => boolean | undefined | Promise<boolean>,
	what: string,
	arg = "",
): Promise<void> {
	for (let i = 0; i < 100; i++) {
		if (await page.evaluate(predicate, arg)) return;
		await sleep(50);
	}
	throw new Error(`✖ timed out waiting for ${what}`);
}

/** Polls until `locator` matches exactly `expected` elements. */
async function untilCount(
	locator: Locator,
	expected: number,
	what: string,
): Promise<void> {
	for (let i = 0; i < 100; i++) {
		if ((await locator.count()) === expected) return;
		await sleep(50);
	}
	throw new Error(
		`✖ timed out waiting for ${what} to have ${expected} item(s), got ${await locator.count()}`,
	);
}

/** Holds every running animation (moves, shakes, CSS transitions) at `ms` so a screenshot can look at it. */
async function holdAnimationsAt(page: Page, ms: number): Promise<void> {
	await page.evaluate((at) => {
		for (const animation of document.getAnimations()) {
			animation.pause();
			animation.currentTime = at;
		}
	}, ms);
}

async function finishAnimations(page: Page): Promise<void> {
	await page.evaluate(() => {
		for (const animation of document.getAnimations()) animation.finish();
	});
}

/** Phone-width screenshot cropped at the bottom of the controls, or the whole screen. */
async function snap(
	page: Page,
	name: string,
	region: "board" | "screen",
): Promise<string> {
	const path = join(EVIDENCE_DIR, name);
	let height = PHONE.height;
	if (region === "board") {
		const controls = await page
			.getByRole("button", { name: "Enviar" })
			.boundingBox();
		if (controls) height = Math.ceil(controls.y + controls.height + 16);
	}
	await page.screenshot({
		path,
		clip: { x: 0, y: 0, width: PHONE.width, height },
	});
	return path;
}

function pressed(board: Locator): Locator {
	return board.getByRole("button", { pressed: true });
}

async function boxOf(locator: Locator) {
	const box = await locator.boundingBox();
	expect(box, "element should be visible");
	return box;
}

if (!existsSync(join(ROOT, "index.html"))) {
	console.error("✖ dist/client/index.html missing. Run `pnpm build` first.");
	process.exit(1);
}
await mkdir(EVIDENCE_DIR, { recursive: true });
if (VIDEO_DIR) await mkdir(VIDEO_DIR, { recursive: true });

// Same selection rule as the app: placeholders (900-999) only while no real puzzle exists.
const allPuzzles: Puzzle[] = await Promise.all(
	puzzleFileNames().map(async (name) =>
		puzzleSchema.parse(
			JSON.parse(await readFile(join(PUZZLES_DIR, name), "utf8")),
		),
	),
);
const everyPlayable = playablePuzzles(allPuzzles);
/** The ordinary puzzles: the ones of the home page and the archive. */
const playable = everyPlayable.filter((p) => !isKids(p));
const kidsPuzzles = everyPlayable.filter(isKids);
/** Where each puzzle opens. */
const pathOf = (p: Puzzle) =>
	`/${isKids(p) ? "ninos" : "rompecabezas"}/${p.id}`;
const dates = [...new Set(playable.map((p) => p.date))].sort();
const firstDay = dayOf(dates[0] as string);
const lastDay = dayOf(dates.at(-1) as string);
/** The first day after them all: until the next deploy, it shows the latest ones. */
const nextDay = lastDay + 1;
const noonOf = (day: number) => new Date(`${dateOf(day)}T12:00`);
const midnightOf = (day: number) => new Date(`${dateOf(day)}T00:00`);
/** The puzzles that a day shows, in their order: its own, or the latest ones before it. */
const puzzlesFor = (day: number) =>
	puzzlesOn(playable, currentDate(playable, day) ?? "");
/** The one it starts on when none has been played. */
const todayId = (day: number) => puzzlesFor(day)[0]?.id;
const typeName = (p: Puzzle) => {
	const type = puzzleType(p);
	const name = type === "pictogram" ? "pictogramas" : TIER_NAMES[type];
	return name.charAt(0).toUpperCase() + name.slice(1);
};
const firstPlayable = playable[0];
expect(firstPlayable, "puzzles/ must contain at least one puzzle");
// Narrowed here so the journey functions below see a defined puzzle too.
const puzzle = firstPlayable;
const other = playable[1] ?? puzzle;
const missingId = Math.max(...allPuzzles.map((p) => p.id)) + 1;
const [yellow, green, blue, purple] = puzzle.groups;
/** Playable puzzles per tier; a tier may be empty. */
const byTier: Record<DifficultyTier, Puzzle[]> = {
	easy: [],
	medium: [],
	hard: [],
};
for (const p of playable) byTier[p.difficulty].push(p);
const populatedTiers = DIFFICULTY_TIERS.filter((t) => byTier[t].length > 0);
/** What each archive filter should list. A pictogram puzzle is listed twice: under its tier and under `Pictogramas`. */
const listedUnder: Record<ArchiveFilter, Puzzle[]> = {
	...byTier,
	pictogram: playable.filter((p) => p.tiles === "pictogram"),
};
/** The first pictogram special, if any: every tile a glyph named by its label. */
const pictogram =
	playable.find((p): p is PictogramPuzzle => p.tiles === "pictogram") ?? null;
/** The chip for a filter reads `Fácil`, `Media`, `Difícil`, `Pictogramas`. */
const chipFor = (filter: ArchiveFilter) =>
	new RegExp(
		`^${filter === "pictogram" ? "Pictogramas" : TIER_NAMES[filter]}$`,
		"i",
	);
const meterName = (tier: DifficultyTier) => `Dificultad: ${TIER_NAMES[tier]}`;

/** What the mark next to a puzzle's number is called: its tier, or `Pictogramas`. */
const markName = (p: Puzzle) =>
	p.tiles === "pictogram" ? "Pictogramas" : meterName(p.difficulty);

/**
 * Asserts the mark next to the puzzle number in `scope`: its name and tooltip,
 * its tier, and one lit bar per tier step, or the icon and no bars on a
 * pictogram puzzle.
 */
async function expectMark(scope: Page | Locator, p: Puzzle) {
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
async function expectTheme(scope: Page | Locator, p: Puzzle, printed: boolean) {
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
const archiveList = (page: Page) =>
	page.getByRole("region", { name: "Rompecabezas abiertos" });

/** The archive at the month that has the puzzle. */
const archiveOf = ({ date }: Puzzle) =>
	`${ORIGIN}${BASE}/archivo?mes=${monthOf(date)}`;

/** The puzzles that the archive lists in a month. */
const inMonth = (puzzles: readonly Puzzle[], month: Month) =>
	puzzles.filter(({ date }) => monthOf(date) === month);

/**
 * Asserts that the archive lists the month's puzzles among these and no other,
 * by day from the newest, with `Hoy` and the tint on the block of `today` and
 * nowhere else, or that it says that the month has none.
 */
async function expectArchiveDays(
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

/** What an archive row reads in each state. */
const ARCHIVE_STATES = {
	none: "Sin jugar",
	playing: "En curso",
	won: "Resuelto",
	lost: "Fallido",
} as const;
type ArchiveState = keyof typeof ARCHIVE_STATES;

/** The scenes in their order. The kids section has all but the one about it. */
const TUTORIAL_SCENES =
	"start yellow green shuffle doubt oneAway clue pair category blue purple kinds calendar kids end".split(
		" ",
	);
const scenesOf = (p: Puzzle) =>
	TUTORIAL_SCENES.filter((scene) => !isKids(p) || scene !== "kids");

/** One puzzle of each kind that has a demo of its own. */
const TUTORIAL_KINDS = [puzzle, pictogram, ...["text", "pictogram"]].flatMap(
	(p) =>
		(typeof p === "string"
			? everyPlayable.find((q) => isKids(q) && q.tiles === p)
			: p) ?? [],
);
const kindOf = (p: Puzzle) =>
	`${isKids(p) ? "kids" : "ordinary"}-${p.tiles === "pictogram" ? "pictures" : "words"}`;

/** What a build of the site is made from. */
const APP_PATHS = [
	"src",
	"public",
	"scripts",
	"puzzles",
	"package.json",
	"tsconfig.json",
	"vite.config.ts",
];
/** The day the kids journeys play on: the invented puzzles before it are open, and the one after it is locked. */
const KIDS_TODAY = "2026-12-06";
/** When the invented ordinary puzzles of that site are open: later than any day the journeys visit. */
const ORDINARY_DAY = lastDay + 500;
/** After this long a second tap surely counts: the page's ticks can come a little late. */
const GUARD_OVER_MS = TIP_GUARD_MS + 200;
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
let kidsSite: Promise<KidsSite> | undefined;
/** Where the site is published. Only there does it count. */
const PUBLISHED = "https://ernestor.github.io";
/** By then a page has counted all it will (`FIRST_COUNT_MS` in src/metrics/page.ts, and some more). */
const COUNTED_MS = 1500;
/** The contexts of the `metrics` part, which are at that address. Any other that tries to count fails its journey. */
const published = new Set<BrowserContext>();

const isCount = (url: string) =>
	new URL(url).hostname.endsWith("goatcounter.com");
/** The later deploys that this run has built. */
const deploys = new Map<string, Promise<Deploy>>();

/** The journeys by part. `pnpm smoke` runs them all; `pnpm smoke sound looks` only those, so parts can run side by side on different ports. */
const PARTS = {
	play: [mainJourneys, wordFitJourney],
	loss: [lossJourney, lossInterruptedJourney, lossRestoredJourney],
	looks: [
		tierHeaderShots,
		pictogramJourneys,
		themeJourneys,
		archiveLayoutJourney,
		reducedMotionJourney,
	],
	days: [
		dailyPuzzlesJourney,
		lockedJourney,
		midnightJourney,
		lateWinJourney,
		timeZoneJourney,
		daySwitchJourney,
		calendarJourney,
		archiveOpeningJourney,
		monthWithoutPuzzlesJourney,
		oldSavesJourney,
		resumedAppJourney,
		replacedPuzzleJourney,
	],
	months: [
		ownMonthJourney,
		monthLostJourney,
		monthRemovedJourney,
		monthEndJourney,
		slowMonthJourney,
		stillRowsJourney,
	],
	changes: [
		openAndCloseJourney,
		closeByLinkJourney,
		slideJourney,
		monthsJourney,
		goOnJourney,
		otherChangesJourney,
	],
	kids: [
		kidsPlayJourney,
		kidsEveryDayJourney,
		kidsLockedJourney,
		kidsLayoutJourney,
		instructionsJourney,
		kidsOfflineJourney,
	],
	menu: [
		menuJourney,
		privacyJourney,
		appearanceFirstPaintJourney,
		appearanceJourney,
		eraseJourney,
		eraseResultsJourney,
		eraseTwiceJourney,
		menuOverEndJourney,
		menuLayoutJourney,
	],
	sound: [
		winSoundJourney,
		soundInMenuJourney,
		brokenAudioJourney,
		soundSwitchLayoutJourney,
		winSoundRender,
	],
	tips: [
		tipsJourney,
		frozenTipJourney,
		tipThenButtonJourney,
		tipsAcrossGroupsJourney,
		oldSaveTipJourney,
		tipLayoutJourney,
	],
	tutorial: [
		tutorialPlaysJourney,
		tutorialOnceJourney,
		tutorialMidGameJourney,
		tutorialOverEndJourney,
		tutorialByHandJourney,
		tutorialLayoutJourney,
		tutorialOfflineJourney,
	],
	a11y: [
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
	],
	metrics: [metricsJourneys],
	errors: [brokenPartsJourney, brokenPagesJourney, oddSavesJourney],
	offline: [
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
	],
};
const PART_NAMES = Object.keys(PARTS) as (keyof typeof PARTS)[];
const asked = process.argv.slice(2);
if (asked.includes("--list")) {
	console.log(JSON.stringify(PART_NAMES));
	process.exit();
}
const unknown = asked.filter((name) => !(name in PARTS));
if (unknown.length > 0) {
	console.error(
		`✖ no smoke part called ${unknown.join(", ")}; there are ${PART_NAMES.join(", ")}.`,
	);
	process.exit(1);
}
const parts = PART_NAMES.filter(
	(name) => asked.length === 0 || asked.includes(name),
);

console.log(
	`Using puzzle #${puzzle.id} (${playable.length} playable of ${allPuzzles.length} files; ${DIFFICULTY_TIERS.map(
		(t) => `${t}: ${byTier[t].map((p) => p.id).join(",") || "none"}`,
	).join(", ")})`,
);

await servePages(ROOT, PORT);
const browser = await openBrowser("chromium", {
	// As strict as a phone: no audio until the player taps.
	args: ["--autoplay-policy=user-gesture-required"],
});
// Each journey sees the site without any saved game, at noon of the last day with a puzzle, when all of
// them are open. The `offline` part lets the service worker in.
/** The browser of somebody who has never been here, which few journeys want: the tutorial opens over the board. */
const newVisitor = visitorsOf(browser);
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
console.log(
	`Chromium ${browser.version()}, ${new Date().toISOString()}, time zone ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
);
let running = "";
// An error on the page is thrown from its event, outside the journey.
process.on("uncaughtException", async (error) => {
	await reportFailure(error);
	process.exit(1);
});
try {
	for (const part of parts)
		for (const journey of PARTS[part]) {
			running = `${part}: ${journey.name}`;
			await withTimeLimit(JOURNEY_LIMIT_MS, journey(browser));
		}
	if (VIDEO_DIR) await recordClip(browser);
	console.log(
		parts.length === PART_NAMES.length
			? "✔ smoke passed"
			: `✔ smoke passed (only ${parts.join(", ")})`,
	);
} catch (error) {
	await reportFailure(error);
	process.exitCode = 1;
} finally {
	// Not longer: a browser that hangs does not close either.
	await inTime(closeBrowsers(), 10_000);
	// Takes the servers along, also the one of a journey that failed.
	process.exit();
}

function visitorsOf(browser: Browser): Browser["newContext"] {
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

/** Logs what every open page showed, as its accessibility tree, and then what failed, with the puzzles' texts replaced by their place in the file. */
async function reportFailure(error: unknown) {
	const MAX_LINES = 80;
	const pages = openContexts().flatMap((context) => context.pages());
	// A word that several puzzles share is named after the one on the screen.
	const open = pages.map((page) => Number(page.url().match(/\d+$/)?.[0]));
	const redact = spoilerFilter([
		...everyPlayable.filter((p) => open.includes(p.id)),
		...everyPlayable,
	]);
	for (const page of pages) {
		const tree = await page
			.locator("body")
			.ariaSnapshot({ timeout: 2000 })
			.catch(() => "(the page did not answer)");
		const lines = tree.split("\n");
		if (lines.length > MAX_LINES)
			lines.splice(MAX_LINES, Infinity, `(${lines.length - MAX_LINES} more)`);
		const { width, height } = page.viewportSize() ?? PHONE;
		console.error(
			redact(
				`\n${page.url()} at ${width}x${height} showed:\n${lines.join("\n")}`,
			),
		);
	}
	const what = error instanceof Error ? error.stack : String(error);
	console.error(redact(`\n✖ ${running} failed\n${what}`));
	if (error instanceof TimeLimitError)
		console.error(
			redact(`It was waiting here:\n${await error.place(closeBrowsers)}`),
		);
}

/** What the page has done with audio since it loaded. Nobody hears a test browser (`openBrowser`), so the journeys assert on this. */
interface AudioLog {
	/** Per `AudioContext`: the event being handled when it was opened. */
	opened: string[];
	/** Per sound played: the state of its context. */
	played: string[];
	contexts: AudioContext[];
}
type AudioWindow = Window & { audioLog: AudioLog };

/** Init script: records into `window.audioLog` while the real audio runs. */
function recordAudio() {
	const log: AudioLog = { opened: [], played: [], contexts: [] };
	(window as unknown as AudioWindow).audioLog = log;
	window.AudioContext = class extends AudioContext {
		constructor() {
			super();
			log.opened.push(window.event?.type ?? "no event");
			log.contexts.push(this);
		}
	};
	// One sound starts all of its tones in one go, so a batch of starts counts once.
	let batch = false;
	const start = AudioScheduledSourceNode.prototype.start;
	AudioScheduledSourceNode.prototype.start = function (when) {
		if (!batch) {
			batch = true;
			log.played.push(this.context.state);
			queueMicrotask(() => {
				batch = false;
			});
		}
		start.call(this, when);
	};
}

/** Asserts how many times audio was opened and played since the page loaded: always inside a tap, never while locked. */
async function expectSounds(page: Page, expected: number, when: string) {
	const { opened, played } = await page.evaluate(() => {
		const { opened, played } = (window as unknown as AudioWindow).audioLog;
		return { opened, played };
	});
	const tapped = opened.filter((event) => event === "click").length;
	const running = played.filter((state) => state === "running").length;
	expect(
		opened.length === expected &&
			played.length === expected &&
			tapped === expected &&
			running === expected,
		`${when} should play the win sound ${expected} time(s), opened by a tap; got opened [${opened}], played [${played}]`,
	);
}

/** The sound needs a moment to unlock before it plays. */
function untilPlayed(page: Page): Promise<void> {
	return until(
		page,
		() => (window as unknown as AudioWindow).audioLog.played.length > 0,
		"the win sound to play",
	);
}

/** The one of the end screen. */
function soundSwitch(scope: Page | Locator): Locator {
	return scope.getByRole("switch", { name: "Sonido al ganar", exact: true });
}

/** The last button of the top bar. */
function menuButton(page: Page): Locator {
	return page
		.getByRole("banner")
		.getByRole("button", { name: "Menú", exact: true });
}

function menu(page: Page): Locator {
	return page.getByRole("menu", { name: "Menú", exact: true });
}

/** Opens the menu, once the page works: its button is there before that. */
async function openMenu(page: Page): Promise<Locator> {
	await until(
		page,
		() => {
			const button = document.querySelector<HTMLElement>(
				'[aria-haspopup="menu"]',
			);
			if (button?.ariaExpanded === "false") button.click();
			return button?.ariaExpanded === "true";
		},
		"the menu to open",
	);
	return menu(page);
}

/** The win sound's item, in the open menu. */
function soundItem(page: Page): Locator {
	return menu(page).getByRole("menuitemcheckbox", {
		name: "Sonido al ganar",
		exact: true,
	});
}

/** `Claro`, `Oscuro` or `Sistema`, in the open menu. */
function lookItem(page: Page, name: string): Locator {
	return menu(page).getByRole("menuitemradio", { name, exact: true });
}

/** One tap on the sound's item, from a closed menu to a closed menu. */
async function tapSound(page: Page) {
	await openMenu(page);
	await soundItem(page).click();
	await page.keyboard.press("Escape");
	await untilCount(menu(page), 0, "the menu");
}

/** Submits every group of `p`, in order, as fast as the board allows. */
async function solveAll(page: Page, p: Puzzle) {
	const board = page.getByLabel("Tablero");
	const labels = pictogramLabels(p);
	for (const group of p.groups) {
		for (const word of group.words)
			await board
				.getByRole("button", { name: labels?.[word] ?? word, exact: true })
				.click();
		await page.getByRole("button", { name: "Enviar" }).click();
	}
}

async function mainJourneys(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		deviceScaleFactor: 2,
		// Headless Chromium has no Web Share API, so Compartir takes the clipboard path.
		permissions: ["clipboard-read", "clipboard-write"],
	});
	await context.addInitScript(recordAudio);
	const page = await context.newPage();
	// A controllable clock: time flows normally until a capture pauses it, which
	// freezes the game's timers (not the browser's animations) so a move or a
	// shake can be photographed halfway through.
	const began = Date.now();
	await page.clock.install({ time: noonOf(lastDay) });
	page.on("pageerror", (error) => {
		throw error;
	});
	const board = page.getByLabel("Tablero");
	const tiles = board.getByRole("button");
	const tile = (word: string) =>
		board.getByRole("button", { name: word, exact: true });
	const enviar = page.getByRole("button", { name: "Enviar" });
	// Each pause jumps further ahead: the fake clock keeps the time the captures
	// skipped, so a target behind it would throw.
	let ahead = 0;
	const pauseClock = () => {
		ahead += 10_000;
		return page.clock.pauseAt(
			noonOf(lastDay).getTime() + Date.now() - began + ahead,
		);
	};

	// Daily puzzle renders on the client from the shell.
	const home = await page.goto(`${ORIGIN}${BASE}/`);
	expect(home?.status() === 200, "home should be served");
	await page
		.getByRole("heading", { name: /Rompecabezas de hoy · #\d+/ })
		.waitFor();
	expect((await tiles.count()) === 16, "daily board should show 16 tiles");
	console.log("✔ daily puzzle renders");

	// Prerendered deep link.
	const deep = await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	expect(deep?.status() === 200, "prerendered puzzle page should be served");
	await page
		.getByRole("heading", { name: `Rompecabezas #${puzzle.id}`, exact: true })
		.waitFor();
	console.log("✔ prerendered deep link works");

	// The tier meter sits next to the heading, named for assistive tech, with the tier's name beside it.
	const headerMeter = await expectMark(page, puzzle);
	expect(
		(await headerMeter.innerText()).trim() ===
			(puzzle.tiles === "pictogram"
				? "Pictogramas"
				: TIER_NAMES[puzzle.difficulty]),
		"the header mark should print its name",
	);
	const headingBox = await boxOf(
		page.getByRole("heading", { name: `Rompecabezas #${puzzle.id}` }),
	);
	const meterBox = await boxOf(headerMeter);
	expect(
		Math.abs(
			meterBox.y + meterBox.height / 2 - (headingBox.y + headingBox.height / 2),
		) < 8 && meterBox.x > headingBox.x + headingBox.width,
		"the meter should sit on the heading's line, to its right",
	);
	console.log(`✔ puzzle header shows the ${puzzle.difficulty} tier meter`);

	// SPA fallback: an unknown path gets 404.html and the client router takes over.
	const missing = await page.goto(`${ORIGIN}${BASE}/rompecabezas/${missingId}`);
	expect(
		missing?.status() === 404,
		"unknown puzzle should be served from 404.html",
	);
	await page.getByText("Ese rompecabezas no existe").waitFor();
	const fallback = await page.goto(
		`${ORIGIN}${BASE}/rompecabezas/${other.id}?spa`,
	);
	expect(
		fallback?.status() === 404,
		"forced fallback should come from 404.html",
	);
	await page
		.getByRole("heading", { name: `Rompecabezas #${other.id}`, exact: true })
		.waitFor();
	expect(
		(await tiles.count()) === 16,
		"client-routed puzzle should show 16 tiles",
	);
	await page.goto(`${ORIGIN}${BASE}/archivo?spa`);
	await untilCount(
		page.locator("nav a.active").getByText("Archivo", { exact: true }),
		1,
		"the archive's link to be marked, though the shell marks `Hoy`",
	);
	expect(
		(await page.locator("nav a.active").count()) === 1,
		"only the link of the page that is open should be marked",
	);
	console.log("✔ 404.html fallback routes on the client");

	// Solve the yellow group. Its tiles travel to the first row, then collapse into the bar.
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await tiles.first().waitFor();
	for (const word of yellow.words) await tile(word).click();
	expect((await pressed(board).count()) === 4, "four tiles should be selected");
	await pauseClock();
	await enviar.click();
	expect(await enviar.isDisabled(), "Enviar locks while the guess plays out");
	// Skip past the bounce: the result lands and the tiles start moving.
	await page.clock.runFor(BOUNCE_TOTAL_MS + 10);
	await until(
		page,
		() => document.getAnimations().some((a) => a.id === "flip"),
		"tiles to start moving",
	);
	await holdAnimationsAt(page, MOTION.move / 2);
	expect(
		(await tiles.count()) === 16,
		"all 16 tiles should still be on the board mid-flight",
	);
	const flight = await snap(page, "solve-flight.png", "board");
	await finishAnimations(page);
	await page.clock.resume();
	await page.getByText(yellow.category, { exact: true }).first().waitFor();
	await until(
		page,
		() => document.getAnimations().length === 0,
		"the solved bar to settle",
	);
	expect(
		(await tiles.count()) === 12,
		"board should shrink to 12 tiles after a solve",
	);
	const bar = await boxOf(board.locator("> div").first());
	const boardBox = await boxOf(board);
	const firstTile = await boxOf(tiles.first());
	expect(
		Math.abs(bar.y - boardBox.y) < 2 && bar.y + bar.height <= firstTile.y,
		"solved bar should sit in the first row, above every tile",
	);
	// Each solved tile that was below the first row swapped places with a tile
	// from that row; every other tile is where the puzzle put it.
	const firstRow = puzzle.words.slice(0, 4);
	const below = puzzle.words.slice(4);
	const shown = await tiles.allTextContents();
	shown.forEach((word, i) => {
		const was = below[i] as string;
		if (yellow.words.includes(was)) {
			expect(
				firstRow.includes(word) && !yellow.words.includes(word),
				`${was}'s old place should hold a tile displaced from the first row, got ${word}`,
			);
		} else {
			expect(word === was, `${was} should not have moved, found ${word}`);
		}
	});
	console.log(`✔ solved group travels to the first row (${flight})`);

	// A one-away guess: the tiles stay selected, shake, and spend a mistake.
	const oneAway = [
		green.words[0],
		green.words[1],
		green.words[2],
		blue.words[0],
	];
	for (const word of oneAway) await tile(word).click();
	await pauseClock();
	await enviar.click();
	await page.clock.runFor(BOUNCE_TOTAL_MS + 10);
	await page.getByText("¡Casi!", { exact: true }).waitFor();
	await until(
		page,
		() => document.getAnimations().length > 0,
		"the shake to start",
	);
	await holdAnimationsAt(page, 90);
	expect(
		(await pressed(board).count()) === 4,
		"a wrong guess should leave its four tiles selected",
	);
	for (const word of oneAway)
		expect(
			(await tile(word).getAttribute("aria-pressed")) === "true",
			`${word} should still be selected`,
		);
	expect(
		(await page.getByLabel("3 de 4").count()) === 1,
		"one mistake should be spent",
	);
	const shake = await snap(page, "wrong-shake.png", "board");
	await finishAnimations(page);
	await page.clock.resume();
	await page.getByText("¡Casi!", { exact: true }).waitFor({ state: "hidden" });
	await page.getByRole("button", { name: "Deseleccionar todo" }).click();
	expect(
		(await pressed(board).count()) === 0,
		"Deseleccionar todo should clear the kept selection",
	);
	console.log(`✔ wrong guess keeps the selection (${shake})`);

	// The same guess again is rejected without spending a mistake and stays selected.
	for (const word of oneAway) await tile(word).click();
	await enviar.click();
	await page.getByText("Ya lo intentaste", { exact: true }).waitFor();
	expect(
		(await page.getByLabel("3 de 4").count()) === 1,
		"repeat should not spend a mistake",
	);
	expect(
		(await pressed(board).count()) === 4,
		"a repeated guess should keep the selection",
	);
	for (const word of oneAway.slice(0, 2)) await tile(word).click();
	expect(
		(await pressed(board).count()) === 2,
		"tapping a selected tile should deselect it",
	);
	await page
		.getByText("Ya lo intentaste", { exact: true })
		.waitFor({ state: "hidden" });
	const midGame = await snap(page, "smoke.png", "board");
	console.log(`✔ repeated guess costs nothing (${midGame})`);

	// Mezclar slides the tiles around, keeps the 12 words and the selection.
	const beforeShuffle = await tiles.allTextContents();
	await page.getByRole("button", { name: "Mezclar" }).click();
	expect(
		await page.evaluate(() =>
			document.getAnimations().some((a) => a.id === "flip"),
		),
		"Mezclar should animate the tiles",
	);
	await until(
		page,
		() => !document.getAnimations().some((a) => a.id === "flip"),
		"the shuffle to settle",
	);
	const afterShuffle = await tiles.allTextContents();
	expect(
		[...afterShuffle].sort().join("|") === [...beforeShuffle].sort().join("|"),
		"shuffle should keep the same 12 words",
	);
	expect(
		afterShuffle.join("|") !== beforeShuffle.join("|"),
		"shuffle should change the order",
	);
	expect(
		(await pressed(board).count()) === 2,
		"shuffle should keep the selection",
	);
	expect(
		Math.abs((await boxOf(board.locator("> div").first())).y - boardBox.y) < 2,
		"the solved bar should stay in the first row after a shuffle",
	);
	console.log("✔ Mezclar animates and keeps the words");
	await expectSounds(
		page,
		0,
		"tapping, solving a group, failing and shuffling",
	);

	// Progress survives a reload.
	await page.reload();
	await page.getByText(yellow.category, { exact: true }).first().waitFor();
	expect(
		(await tiles.count()) === 12,
		"solved group should persist across reloads",
	);
	expect(
		(await page.getByLabel("3 de 4").count()) === 1,
		"mistakes should persist across reloads",
	);
	console.log("✔ guesses persist in localStorage");

	// Archive reflects progress.
	await page.goto(archiveOf(puzzle));
	await page
		.getByRole("link", {
			name: new RegExp(`^Rompecabezas #${puzzle.id}(?!\\d)`),
		})
		.getByText("En curso")
		.waitFor();
	console.log("✔ archive shows progress");

	// Finish the game: confetti bursts, then the end screen with the share text.
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await tiles.first().waitFor();
	for (const group of [green, blue]) {
		for (const word of group.words) await tile(word).click();
		await enviar.click();
		await page.getByText(group.category, { exact: true }).first().waitFor();
	}
	for (const word of purple.words) await tile(word).click();
	await expectSounds(page, 0, "the third group");
	await pauseClock();
	await enviar.click();
	// Up to the end of the collapse: audio is unlocked by the tap, and silent until the confetti.
	const burst = BOUNCE_TOTAL_MS + MOTION.move + MOTION.merge;
	await page.clock.runFor(burst - 20);
	const early = await page.evaluate(() => {
		const { opened, played } = (window as unknown as AudioWindow).audioLog;
		return `${opened} ${played.length} ${document.querySelectorAll("[data-confetti]").length}`;
	});
	expect(
		early === "click 0 0",
		`the winning tap should open audio and play nothing yet, got ${early}`,
	);
	// Past the collapse, then let the confetti draw a few frames.
	await page.clock.runFor(30);
	await page.getByText(purple.category, { exact: true }).first().waitFor();
	await until(
		page,
		() => document.querySelector("[data-confetti]") !== null,
		"the confetti to appear",
	);
	await untilPlayed(page);
	await page.clock.runFor(450);
	expect(
		(await page.getByRole("dialog").count()) === 0,
		"the end screen should wait for the confetti",
	);
	const win = await snap(page, "win-confetti.png", "screen");
	// The bar landed 10 ms before the confetti was looked for.
	await page.clock.runFor(MOTION.endScreenDelay - 10 - 450 - 20);
	expect(
		(await page.getByRole("dialog").count()) === 0,
		`a win should open the end screen after ${MOTION.endScreenDelay} ms, not before`,
	);
	await page.clock.runFor(20);
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("heading", { name: "¡Excelente!" }).waitFor();
	await page.clock.resume();
	// The in-app grid is flat squares with a text label per row; emoji live only in the shared text.
	const rows = await dialog
		.getByRole("list", { name: "Intentos" })
		.getByRole("listitem")
		.allTextContents();
	const expectedRows = [
		"Intento 1: amarillo, amarillo, amarillo, amarillo",
		"Intento 2: verde, verde, verde, azul",
		"Intento 3: verde, verde, verde, verde",
		"Intento 4: azul, azul, azul, azul",
		"Intento 5: morado, morado, morado, morado",
	];
	expect(
		rows.join("\n") === expectedRows.join("\n"),
		`result grid should match guesses, got ${rows.join(" / ")}`,
	);
	expect(
		!/[🟨🟩🟦🟪]/u.test(await dialog.innerText()),
		"the end screen should not render emoji squares",
	);
	await dialog.getByText(purple.explanation, { exact: true }).waitFor();
	await expectMark(dialog, puzzle);
	const endScreen = await snap(page, "end-screen.png", "screen");
	await dialog.getByRole("button", { name: "Compartir" }).click();
	const toast = page.getByText("Resultado copiado", { exact: true });
	await toast.waitFor();
	// The toast ignores pointer events, so hit testing cannot see it: it has to be a layer of the dialog, after the panel.
	expect(
		await toast.evaluate((el) => {
			const layer = el.closest("dialog:modal > :last-child");
			return layer !== null && Number(getComputedStyle(layer).zIndex) > 0;
		}),
		"the toast should render above the end screen",
	);
	const shared = await page.evaluate(() => navigator.clipboard.readText());
	expect(
		shared ===
			`Conexiones #${puzzle.id}\nDificultad: ${TIER_NAMES[puzzle.difficulty]}\n🟨🟨🟨🟨\n🟩🟩🟩🟦\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪\nhttps://ernestor.github.io/conexiones/`,
		`shared text should name the tier and keep the emoji grid, got ${JSON.stringify(shared)}`,
	);
	console.log(
		`✔ end screen shows the tier meter and flat squares, share text names the tier and keeps emoji (${endScreen})`,
	);
	await expectSounds(page, 1, "a win");
	console.log(
		`✔ win celebrates with confetti and sound before the end screen (${win})`,
	);

	// A loss reveals the remaining groups one by one, with no confetti.
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${other.id}`);
	await tiles.first().waitFor();
	const groups = other.groups;
	for (let i = 0; i < 4; i++) {
		const own = groups[i] as (typeof groups)[number];
		const outsider = groups[(i + 1) % 4] as (typeof groups)[number];
		// The previous wrong guess is still selected; start each guess clean.
		if ((await pressed(board).count()) > 0)
			await page.getByRole("button", { name: "Deseleccionar todo" }).click();
		for (const word of [...own.words.slice(0, 3), outsider.words[0]])
			await tile(word).click();
		await enviar.click();
		await page.getByText("¡Casi!", { exact: true }).waitFor();
		await page
			.getByText("¡Casi!", { exact: true })
			.waitFor({ state: "hidden" });
	}
	await untilCount(board.locator("> div"), 4, "the revealed groups");
	await untilCount(tiles, 0, "the tiles left after the reveal");
	for (const group of groups)
		await board.getByText(group.category, { exact: true }).waitFor();
	expect((await dialog.count()) === 0, "the groups should stay in sight");
	await settle(page);
	await page.clock.fastForward(LOSS_END_SCREEN_MS);
	await dialog.getByRole("heading", { name: "La próxima vez será" }).waitFor();
	expect(
		(await page.locator("[data-confetti]").count()) === 0,
		"a loss should not celebrate",
	);
	await expectSounds(page, 0, "a loss");
	console.log("✔ loss reveals every group without confetti or sound");

	// Archive filter: chips drive ?dificultad=…, the list, the marks and Aleatorio follow it, and the URL survives a reload.
	await page.goto(`${ORIGIN}${BASE}/archivo`);
	const archiveRows = archiveList(page).getByRole("listitem");
	const filters = page.getByRole("group", { name: "Filtrar rompecabezas" });
	await expectArchiveDays(page, playable, lastDay, "under Todos");
	await filters.getByRole("button", { name: "Todos", pressed: true }).waitFor();
	expect(
		(await filters.getByRole("button").allTextContents()).join(" ") ===
			"Todos Fácil Media Difícil Pictogramas",
		"the filter chips should read Todos, Fácil, Media, Difícil, Pictogramas",
	);
	const months = [...new Set(dates.map(monthOf))];
	for (const month of months) {
		await page.goto(`${ORIGIN}${BASE}/archivo?mes=${month}`);
		await expectArchiveDays(page, playable, lastDay, `in ${month}`, month);
		for (const p of inMonth(playable, month)) {
			const row = page.getByRole("link", {
				name: new RegExp(`^Rompecabezas #${p.id}(?!\\d)`),
			});
			await expectMark(row, p);
			await expectTheme(row, p, false);
		}
	}
	/** The list, the marks and the one pressed chip all match `filter`. */
	const expectFiltered = async (
		filter: ArchiveFilter,
		month: Month,
		when: string,
	) => {
		await expectArchiveDays(
			page,
			listedUnder[filter],
			lastDay,
			`under ${filter} ${when}`,
			month,
		);
		const expected = inMonth(listedUnder[filter], month);
		// Pictogram puzzles are medium: they stay under `Media`, marked by their icon.
		for (const name of new Set(playable.map(markName)))
			expect(
				(await archiveRows.getByRole("img", { name, exact: true }).count()) ===
					expected.filter((p) => markName(p) === name).length,
				`the ${filter} rows should carry the right number of ${name} marks ${when}`,
			);
		const active = await filters
			.getByRole("button", { pressed: true })
			.allTextContents();
		expect(
			active.length === 1 && chipFor(filter).test(active[0] ?? ""),
			`${filter} should be the only pressed chip ${when}, got ${active.join(", ")}`,
		);
		if (expected.length === 0)
			await page
				.getByText(
					`No hay rompecabezas abiertos ${filter === "pictogram" ? "de pictogramas" : `de dificultad ${TIER_NAMES[filter]}`} en ${monthName(month)}.`,
					{ exact: true },
				)
				.waitFor();
	};
	const random = page.getByRole("button", { name: "Aleatorio" });
	let shot = "";
	for (const filter of ARCHIVE_FILTERS)
		for (const month of months) {
			await page.goto(`${ORIGIN}${BASE}/archivo?mes=${month}`);
			await filters.getByRole("button", { name: chipFor(filter) }).click();
			await page.waitForURL(
				(url) =>
					url.searchParams.get("dificultad") === FILTER_SLUGS[filter] &&
					url.searchParams.get("mes") === month,
			);
			await expectFiltered(filter, month, `in ${month} after a tap`);
			await page.reload();
			await expectFiltered(filter, month, `in ${month} after a reload`);
			// `Aleatorio` picks from every month, also when the one in sight has none.
			if (listedUnder[filter].length === 0) {
				expect(
					await random.isDisabled(),
					`Aleatorio should be disabled when ${filter} is empty`,
				);
				continue;
			}
			shot = await snap(page, "archive-filter.png", "screen");
			await random.click();
			await page.waitForURL(/\/rompecabezas\/\d+$/);
			const openedId = Number(page.url().split("/").pop());
			expect(
				listedUnder[filter].some((p) => p.id === openedId),
				`Aleatorio under ${filter} should open one of its puzzles, opened #${openedId}`,
			);
		}
	// An unknown value means no filter.
	await page.goto(`${ORIGIN}${BASE}/archivo?dificultad=brutal`);
	await filters.getByRole("button", { name: "Todos", pressed: true }).waitFor();
	await expectArchiveDays(page, playable, lastDay, "under an unknown filter");
	console.log(
		`✔ archive filters by tier and by pictograms through the URL (${shot})`,
	);
	await context.close();
}

/** Lets React run the effects of what is on the page, which start timers, before the paused clock moves on. */
async function settle(page: Page): Promise<void> {
	await page.evaluate(async () => {
		for (let i = 0; i < 3; i++)
			await new Promise((resolve) => {
				const { port1, port2 } = new MessageChannel();
				port1.onmessage = resolve;
				port2.postMessage(null);
			});
	});
}

/** The button that opens the end screen of a finished game. */
function endButton(page: Page): Locator {
	return page.getByRole("button", { name: "Ver resultado", exact: true });
}

interface Loss {
	page: Page;
	/** Lets the reveal play out: all four groups in their bars, and the wait begins. */
	reveal: () => Promise<void>;
	close: () => Promise<void>;
}

/** Loses `p` and stops the clock at that moment: three wrong guesses are saved, the fourth is played. */
async function lose(
	browser: Browser,
	p: Puzzle,
	{ viewport = PHONE, reduced = false } = {},
): Promise<Loss> {
	const context = await browser.newContext({
		viewport,
		reducedMotion: reduced ? "reduce" : "no-preference",
	});
	const page = watched(await context.newPage());
	const start = noonOf(lastDay).getTime();
	await page.clock.install({ time: start });
	const [[key, value]] = savedGame(p, "lost") as [[string, string]];
	const saved = JSON.parse(value);
	const last: string[] = saved.guesses.pop();
	await page.addInitScript(
		([key, value]) => {
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[key, JSON.stringify({ ...saved, recorded: false })] as const,
	);
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${p.id}`);
	await mistakeDots(page, 1).waitFor();
	const board = page.getByLabel("Tablero");
	const labels = pictogramLabels(p);
	for (const word of last)
		await board
			.getByRole("button", { name: labels?.[word] ?? word, exact: true })
			.click();
	await page.clock.pauseAt(start + 3_600_000);
	const enviar = page.getByRole("button", { name: "Enviar" });
	// The least a player has to scroll to reach it: whatever comes under it is out of view.
	await enviar.evaluate((el) =>
		el.scrollIntoView({ block: "nearest", behavior: "instant" }),
	);
	await page.evaluate(() => {
		const scrolls: number[] = [];
		Object.assign(window, { scrolls });
		// The event of the scroll above is still to come.
		const start = scrollY;
		addEventListener("scroll", () => {
			if (scrollY !== start) scrolls.push(scrollY);
		});
	});
	await enviar.click();
	if (!reduced) await page.clock.runFor(BOUNCE_TOTAL_MS);
	await mistakeDots(page, 0).waitFor();
	return {
		page,
		reveal: async () => {
			await page.clock.runFor(
				3 * MOTION.revealGap +
					(reduced ? 0 : MOTION.shake + 250 + 4 * (MOTION.move + MOTION.merge)),
			);
			await expectRevealed(page, p);
			await settle(page);
		},
		close: () => context.close(),
	};
}

async function expectRevealed(page: Page, p: Puzzle) {
	const board = page.getByLabel("Tablero");
	await untilCount(board.locator("> div"), 4, "the revealed groups");
	await untilCount(board.getByRole("button"), 0, "the tiles left");
	for (const { category } of p.groups)
		await board.getByText(category, { exact: true }).waitFor();
}

/** `Ver resultado` and the four groups are whole on the screen, with nothing over them, once the page has stopped moving. */
async function expectLossInView(page: Page, what: string) {
	const hidden = () =>
		page.evaluate(() => {
			const button = [...document.querySelectorAll("button")].find(
				(el) => el.textContent === "Ver resultado",
			);
			const bars = document.querySelector('[aria-label="Tablero"]')?.children;
			const cut = (el: Element | undefined) => {
				if (!el) return true;
				const { left, right, top, bottom } = el.getBoundingClientRect();
				const middle = (left + right) / 2;
				return [
					[middle, top + 1],
					[middle, bottom - 1],
					[left + 8, (top + bottom) / 2],
					[right - 8, (top + bottom) / 2],
				].some(
					([x, y]) =>
						!el.contains(document.elementFromPoint(x as number, y as number)),
				);
			};
			return [
				...(cut(button) ? ["the button"] : []),
				...[...(bars ?? [])].flatMap((bar, i) =>
					cut(bar) ? [`group ${i + 1}`] : [],
				),
			].join(", ");
		});
	let last = "";
	for (let i = 0; i < 40; i++) {
		last = await hidden();
		if (last === "") break;
		await sleep(50);
	}
	expect(last === "", `${last} should be whole on the screen ${what}`);
	// A smooth scroll can go on for a little after that.
	for (let y = -1, i = 0; i < 40; i++) {
		const now = await page.evaluate(() => scrollY);
		if (now === y) return;
		y = now;
		await sleep(100);
	}
}

/** Games played, as kept on the device. */
function gamesPlayed(page: Page): Promise<number> {
	return page.evaluate(
		() => JSON.parse(localStorage.getItem("conexiones:stats") ?? "{}").played,
	);
}

/** The end screen is closed and stays so, whatever time passes, until the button opens it. */
async function expectNeverOpens(page: Page, p: Puzzle, when: string) {
	const dialog = page.getByRole("dialog");
	await settle(page);
	await page.clock.runFor(FOR_EVER);
	await settle(page);
	expect(
		(await dialog.count()) === 0,
		`the end screen should not open by itself ${when}`,
	);
	await expectRevealed(page, p);
	await endButton(page).click();
	await dialog.waitFor();
}

/** After a loss the four groups stay in sight, whole, for 20 seconds, on every kind of puzzle; the game is counted at once. */
async function lossJourney(browser: Browser) {
	const kinds = [
		["text", playable.find((p) => p.tiles !== "pictogram" && !p.theme)],
		["pictogram", pictogram],
		["themed", playable.find((p) => p.theme)],
	] as const;
	expect(LOSS_END_SCREEN_MS === 20_000, "the wait should be 20 seconds");
	const tried: string[] = [];
	for (const [kind, p] of kinds) {
		if (!p) continue;
		for (const [i, viewport] of LOSS_SCREENS.entries()) {
			const reduced = i % 2 === 0;
			const size = `${viewport.width}x${viewport.height}`;
			const what = `(${kind}, ${size}${reduced ? ", reduced motion" : ""})`;
			const { page, reveal, close } = await lose(browser, p, {
				viewport,
				reduced,
			});
			const dialog = page.getByRole("dialog");
			await endButton(page).waitFor();
			await page
				.getByRole("status")
				.getByText(/^Fin de la partida/)
				.waitFor();
			expect(
				(await gamesPlayed(page)) === 1,
				`a loss should count at once ${what}`,
			);
			const place = () =>
				page.evaluate(
					() => `${scrollY}px, ${document.activeElement?.textContent}`,
				);
			await reveal();
			await expectLossInView(page, `after the loss ${what}`);
			const scrolls = await page.evaluate(
				() => (window as unknown as { scrolls: number[] }).scrolls,
			);
			expect(
				!reduced || new Set(scrolls).size <= 1,
				`reduced motion should scroll in one step ${what}, got ${scrolls.join(", ")}`,
			);
			const before = await place();
			expect(
				before.endsWith(" Enviar"),
				`the loss should not move the focus ${what}, got ${before}`,
			);
			await page.clock.runFor(LOSS_END_SCREEN_MS - 1000);
			await settle(page);
			expect(
				(await dialog.count()) === 0,
				`the end screen should not be there at 19 s ${what}`,
			);
			const after = await place();
			expect(
				after === before,
				`the wait should move neither the page nor the focus ${what}, got ${before} and then ${after}`,
			);
			await expectLossInView(page, `at 19 s ${what}`);
			await page.clock.runFor(1000);
			await dialog
				.getByRole("heading", { name: "La próxima vez será" })
				.waitFor();
			// Back from the top of the page, where the button is out of view on a short phone.
			await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
			await dialog.getByRole("button", { name: "Ver tablero" }).click();
			await expectLossInView(page, `after the end screen closes ${what}`);
			await expectNeverOpens(page, p, `once closed ${what}`);
			expect((await gamesPlayed(page)) === 1, `a loss counts once ${what}`);
			await close();
		}
		tried.push(kind);
	}
	const sizes = LOSS_SCREENS.map(({ width, height }) => `${width}x${height}`);
	console.log(
		`✔ a loss shows its groups and the button for 20 s, then the end screen, once (${tried.join(", ")}; ${sizes.join(", ")})`,
	);
}

/** Whatever the player does during the wait, or the reveal, comes before the end screen's own opening. */
async function lossInterruptedJourney(browser: Browser) {
	const p =
		playable.find((q) => puzzlesFor(dayOf(q.date)).length > 1) ?? puzzle;

	for (const reveals of [false, true]) {
		const { page, reveal, close } = await lose(browser, p);
		const when = `opened by hand during the ${reveals ? "wait" : "reveal"}`;
		if (reveals) await reveal();
		// Halfway through the second group.
		else await page.clock.runFor(MOTION.shake + 250 + 1400);
		await endButton(page).click();
		const dialog = page.getByRole("dialog");
		await dialog.waitFor();
		await dialog.getByRole("button", { name: "Ver tablero" }).click();
		await expectRevealed(page, p);
		await expectNeverOpens(page, p, when);
		await close();
	}

	const away = await lose(browser, p);
	await away.reveal();
	await comeBack(away.page);
	await expectNeverOpens(away.page, p, "after the player leaves the app");
	await away.close();

	const reading = await lose(browser, p);
	await reading.reveal();
	await helpButton(reading.page).click();
	await reading.page.clock.runFor(FOR_EVER);
	await settle(reading.page);
	expect(
		(await reading.page.getByRole("dialog").count()) === 1,
		"the end screen should not open under the help",
	);
	await tutorial(reading.page).getByRole("button", { name: "Cerrar" }).click();
	await expectNeverOpens(reading.page, p, "after the help");
	await reading.close();

	const [next] = puzzlesFor(dayOf(p.date)).filter(({ id }) => id !== p.id);
	if (next) {
		const { page, reveal, close } = await lose(browser, p);
		await reveal();
		await daySwitch(page)
			.getByRole("link", { name: new RegExp(`^${typeName(next)}`) })
			.click();
		await page
			.getByRole("heading", { name: `Rompecabezas #${next.id}`, exact: true })
			.waitFor();
		await settle(page);
		await page.clock.runFor(FOR_EVER);
		await settle(page);
		expect(
			(await page.getByRole("dialog").count()) === 0,
			"the end screen of a puzzle should not open over the next one",
		);
		expect(
			(await page.getByRole("status").getByText(/./).count()) === 0,
			"a new board should not announce the loss of the one before",
		);
		await close();
	}
	console.log(
		"✔ the end screen of a loss never opens by itself once the player opens it, leaves, reads the help or changes puzzle",
	);
}

/** Coming back to a lost puzzle, by a reload or from the archive, is opening a finished one: its end screen is there at once, and only once. */
async function lossRestoredJourney(browser: Browser) {
	const { page, reveal, close } = await lose(browser, puzzle);
	const dialog = page.getByRole("dialog");
	await reveal();
	await page.clock.runFor(LOSS_END_SCREEN_MS / 2);
	await page.clock.resume();
	await page.reload();
	await dialog.getByRole("heading", { name: "La próxima vez será" }).waitFor();
	expect((await gamesPlayed(page)) === 1, "a reload should not count the loss");
	await dialog.getByRole("button", { name: "Ver tablero" }).click();
	await expectNeverOpens(page, puzzle, "after a reload");
	await dialog.getByRole("link", { name: "Archivo" }).click();
	await page.getByRole("heading", { name: "Archivo" }).waitFor();
	await page.goBack();
	await dialog.waitFor();
	console.log("✔ a reload during the wait shows the end screen at once");
	await close();
}

/** One phone-width shot of the puzzle header per tier that has a puzzle, light and dark, in fresh contexts (no saved games). */
async function tierHeaderShots(browser: Browser) {
	for (const colorScheme of ["light", "dark"] as const) {
		const context = await browser.newContext({
			viewport: PHONE,
			deviceScaleFactor: 2,
			colorScheme,
		});
		const page = await context.newPage();
		page.on("pageerror", (error) => {
			throw error;
		});
		await tierHeaderShotsIn(page, colorScheme === "dark" ? "-dark" : "");
		await context.close();
	}
}

async function tierHeaderShotsIn(page: Page, suffix: string) {
	for (const tier of populatedTiers) {
		// The pictogram journey photographs its own header.
		const sample = byTier[tier].find((p) => p.tiles === "text");
		if (!sample) continue;
		await page.goto(`${ORIGIN}${BASE}/rompecabezas/${sample.id}`);
		await page
			.getByRole("heading", { name: `Rompecabezas #${sample.id}`, exact: true })
			.waitFor();
		await expectMark(page, sample);
		const firstTile = await boxOf(
			page.getByLabel("Tablero").getByRole("button").first(),
		);
		const path = join(EVIDENCE_DIR, `header-${tier}${suffix}.png`);
		await page.screenshot({
			path,
			clip: {
				x: 0,
				y: 0,
				width: PHONE.width,
				height: Math.ceil(firstTile.y + firstTile.height + 8),
			},
		});
		console.log(`✔ ${tier} header captured from #${sample.id} (${path})`);
	}
}

/** The pictogram special, played to the end in light and dark mode, plus its archive badge. */
async function pictogramJourneys(browser: Browser) {
	if (!pictogram) {
		console.log(
			"· puzzles/ has no pictogram puzzle; pictogram journeys not exercised",
		);
		return;
	}
	for (const colorScheme of ["light", "dark"] as const) {
		const context = await browser.newContext({
			viewport: PHONE,
			deviceScaleFactor: 2,
			colorScheme,
			permissions: ["clipboard-read", "clipboard-write"],
		});
		const page = await context.newPage();
		page.on("pageerror", (error) => {
			throw error;
		});
		await pictogramJourney(
			page,
			pictogram,
			colorScheme === "dark" ? "-dark" : "",
		);
		await context.close();
	}
	await pictogramArchive(browser, pictogram);
}

async function pictogramJourney(
	page: Page,
	special: PictogramPuzzle,
	suffix: string,
) {
	const { labels } = special;
	const nameOf = (glyph: string) => labels[glyph] ?? glyph;
	const board = page.getByLabel("Tablero");
	const tiles = board.getByRole("button");
	const tile = (glyph: string) =>
		board.getByRole("button", { name: nameOf(glyph), exact: true });
	const enviar = page.getByRole("button", { name: "Enviar" });
	const [yellow, green, blue, purple] = special.groups;

	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${special.id}`);
	await page
		.getByRole("heading", { name: `Rompecabezas #${special.id}`, exact: true })
		.waitFor();
	await page
		.getByText("Forma cuatro grupos de cuatro pictogramas.", { exact: true })
		.waitFor();
	const mark = await expectMark(page, special);
	expect(
		(await mark.innerText()).trim() === "Pictogramas",
		"the header should print Pictogramas where the tier's name goes",
	);
	expect(
		(await tiles.count()) === 16,
		"a pictogram board should show 16 tiles",
	);
	// Every tile is named by its label for assistive tech and shows only its glyph, large, in the pictogram font.
	await page.evaluate(() => document.fonts.ready);
	for (const glyph of special.words) {
		expect(
			(await tile(glyph).textContent()) === glyph,
			`the tile named ${nameOf(glyph)} should show only ${glyph}`,
		);
	}
	for (const label of Object.values(labels)) {
		expect(
			(await board.getByText(label, { exact: true }).count()) === 0,
			`"${label}" must not be visible while playing`,
		);
	}
	const glyph = await tiles
		.first()
		.locator("span")
		.evaluate((el) => {
			const style = getComputedStyle(el);
			const faces = [...document.fonts]
				.filter((face) => face.family.replace(/"/g, "") === "Noto Emoji")
				.map((face) => face.status);
			return {
				family: style.fontFamily,
				size: Number.parseFloat(style.fontSize),
				drawn: document.fonts.check(
					`${style.fontSize} "Noto Emoji"`,
					el.textContent ?? "",
				),
				faces,
			};
		});
	expect(
		glyph.family.startsWith('"Noto Emoji"'),
		`glyphs should ask for the pictogram font first, got ${glyph.family}`,
	);
	expect(
		glyph.drawn &&
			glyph.faces.includes("loaded") &&
			// The pictures of later months are in files that this page has no use for.
			glyph.faces.every(
				(status) => status === "loaded" || status === "unloaded",
			),
		`the pictogram font should be loaded, got ${JSON.stringify(glyph.faces)}`,
	);
	expect(glyph.size >= 28, `glyphs should be large, got ${glyph.size}px`);
	const boardShot = await snap(page, `pictogram-board${suffix}.png`, "board");

	// Solve the yellow group by tapping tiles by name; the bar shows the glyphs and reads the names.
	for (const entry of yellow.words) await tile(entry).click();
	await enviar.click();
	await page.getByText(yellow.category, { exact: true }).first().waitFor();
	await until(
		page,
		() => document.getAnimations().length === 0,
		"the solved bar to settle",
	);
	const bar = board.locator("> div").first();
	const shownGlyphs = await bar.locator('[aria-hidden="true"]').innerText();
	const barText = (await bar.textContent()) ?? "";
	for (const entry of yellow.words) {
		expect(
			shownGlyphs.includes(entry) && barText.includes(nameOf(entry)),
			`the solved bar should show ${entry} and read "${nameOf(entry)}"`,
		);
	}
	expect(
		(await tiles.count()) === 12,
		"the board should shrink to 12 glyphs after a solve",
	);
	const solvedShot = await snap(page, `pictogram-solved${suffix}.png`, "board");

	// Finish: the end screen pairs every glyph with its name, the share text says Pictogramas.
	for (const group of [green, blue, purple]) {
		for (const entry of group.words) await tile(entry).click();
		await enviar.click();
		await page.getByText(group.category, { exact: true }).first().waitFor();
	}
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("heading", { name: "¡Perfecto!" }).waitFor();
	expect(
		(await (await expectMark(dialog, special)).innerText()).trim() ===
			"Pictogramas",
		"the end screen should print Pictogramas beside the icon",
	);
	const explained = (
		await dialog
			.getByRole("list", { name: "Explicación de los grupos" })
			.innerText()
	).toLocaleLowerCase("es");
	for (const entry of special.words) {
		expect(
			explained.includes(entry) &&
				explained.includes(nameOf(entry).toLocaleLowerCase("es")),
			`the end screen should pair ${entry} with "${nameOf(entry)}"`,
		);
	}
	const endShot = await snap(page, `pictogram-end${suffix}.png`, "screen");
	await dialog.getByRole("button", { name: "Compartir" }).click();
	await page.getByText("Resultado copiado", { exact: true }).waitFor();
	const shared = await page.evaluate(() => navigator.clipboard.readText());
	expect(
		shared.startsWith(
			`Conexiones #${special.id} · Pictogramas\nDificultad: media\n🟨🟨🟨🟨\n`,
		),
		`shared text should start with the pictogram header, got ${JSON.stringify(shared)}`,
	);
	console.log(
		`✔ pictogram puzzle #${special.id} plays end to end${suffix ? " in dark mode" : ""} (${boardShot}, ${solvedShot}, ${endShot})`,
	);
}

/** On a first visit, when no font can be left over from another page. */
async function pictogramArchive(browser: Browser, special: PictogramPuzzle) {
	// The archive marks pictogram puzzles, and only them, with the icon alone, and needs no font for it.
	const context = await browser.newContext({ viewport: PHONE });
	const page = await context.newPage();
	const fonts: string[] = [];
	page.on("request", (request) => {
		if (request.resourceType() === "font") fonts.push(request.url());
	});
	await page.goto(archiveOf(special));
	const rows = archiveList(page);
	const row = rows.getByRole("link", {
		name: new RegExp(`^Rompecabezas #${special.id}(?!\\d)`),
	});
	expect(
		(await (await expectMark(row, special)).innerText()).trim() === "",
		"an archive row should show the icon without its name",
	);
	expect(
		(await rows
			.getByRole("img", { name: "Pictogramas", exact: true })
			.count()) ===
			inMonth(listedUnder.pictogram, monthOf(special.date)).length,
		"only pictogram puzzles should carry the icon",
	);
	await page.evaluate(() => document.fonts.ready);
	expect(
		fonts.length === 0,
		`the archive should load no font, got ${fonts.join(", ")}`,
	);
	console.log("✔ archive marks the pictogram puzzle with its icon, no font");
	await context.close();
}

/** The localStorage entry that puts `p` in `state`. */
function savedGame(p: Puzzle, state: ArchiveState): [string, string][] {
	if (state === "none") return [];
	const solve = p.groups.map((group) => group.words);
	const wrong = p.groups.map((group, i) => [
		...group.words.slice(0, 3),
		p.groups[(i + 1) % 4]?.words[0],
	]);
	const guesses =
		state === "won" ? solve : state === "lost" ? wrong : wrong.slice(0, 1);
	return [
		[
			`conexiones:puzzle:${p.id}`,
			JSON.stringify({
				v: 1,
				order: p.words,
				guesses,
				recorded: state !== "playing",
			}),
		],
	];
}

/** Everything wrong with the archive's layout right now: text broken over two lines, a day's title that runs into the rows, parts outside their row or on top of each other, filter chips cut off or too small to tap. */
function archiveLayoutProblems(): string[] {
	const problems: string[] = [];
	const filters = document.querySelector("fieldset") as HTMLElement;
	const list = filters.parentElement as HTMLElement;
	// The section's width, not the fieldset's: a fieldset grows with chips that do not wrap.
	const area = list.getBoundingClientRect();
	const chips = [...filters.querySelectorAll("button")].map((el) => {
		const text = document.createRange();
		text.selectNodeContents(el);
		return {
			el,
			name: el.textContent,
			box: el.getBoundingClientRect(),
			text: text.getBoundingClientRect(),
			line: Number.parseFloat(getComputedStyle(el).lineHeight),
		};
	});
	if (chips.length !== 5)
		problems.push(`expected 5 filter chips, found ${chips.length}`);
	chips.forEach(({ el, name, box, text, line }, i) => {
		const report = (what: string) =>
			problems.push(`filter chip "${name}" ${what}`);
		if (text.height > line * 1.5) report("breaks over two lines");
		if (
			el.scrollWidth > el.clientWidth ||
			text.left < box.left ||
			text.right > box.right
		)
			report("cuts its text");
		if (box.left < area.left - 0.5 || box.right > area.right + 0.5)
			report("leaves the filter row");
		if (box.height < 40 || box.width < 40)
			report(`is small to tap: ${box.width} x ${box.height}`);
		for (const other of chips.slice(i + 1))
			if (
				box.right > other.box.left &&
				other.box.right > box.left &&
				box.bottom > other.box.top &&
				other.box.bottom > box.top
			)
				report(`runs into "${other.name}"`);
	});
	const fontSize = (el: Element) =>
		Number.parseFloat(getComputedStyle(el).fontSize);
	const heading = list.querySelector("h2") as HTMLElement;
	let above = filters.getBoundingClientRect().bottom;
	for (const title of list.querySelectorAll("h3")) {
		const report = (what: string) =>
			problems.push(`day title "${title.textContent}" ${what}`);
		const rows = title.nextElementSibling as HTMLElement;
		const text = document.createRange();
		text.selectNodeContents(title);
		const box = text.getBoundingClientRect();
		if (
			box.height >
			Number.parseFloat(getComputedStyle(title).lineHeight) * 1.5
		)
			report("breaks over two lines");
		if (box.left < area.left - 0.5 || box.right > area.right + 0.5)
			report("leaves the list");
		if (box.top < above) report("runs into what is above it");
		if (box.bottom > rows.getBoundingClientRect().top)
			report("runs into its rows");
		if (fontSize(title) >= fontSize(heading))
			report("is as large as the page's other headings");
		above = rows.getBoundingClientRect().bottom;
	}
	for (const link of list.querySelectorAll<HTMLElement>("ol a")) {
		const row = link.getBoundingClientRect();
		const style = getComputedStyle(link);
		const left = row.left + Number.parseFloat(style.paddingLeft);
		const right = row.right - Number.parseFloat(style.paddingRight);
		const status = link.lastElementChild as HTMLElement;
		const parts = [...(link.firstElementChild?.children ?? []), status].map(
			(el) => ({
				name:
					el.getAttribute("aria-label") ??
					(el.textContent as string).replace(/\s+/g, " "),
				box: el.getBoundingClientRect(),
				line: Number.parseFloat(getComputedStyle(el).lineHeight),
			}),
		);
		const report = (what: string) =>
			problems.push(`${parts[0]?.name} (${parts.at(-1)?.name}): ${what}`);
		if (parts.length < 3) report(`expected 3 parts, found ${parts.length}`);
		parts.forEach(({ name, box, line }, i) => {
			if (box.height > line * 1.5) report(`"${name}" breaks over two lines`);
			if (
				box.left < left - 0.5 ||
				box.right > right + 0.5 ||
				box.top < row.top ||
				box.bottom > row.bottom
			)
				report(`"${name}" leaves the row`);
			for (const other of parts.slice(i + 1))
				if (
					Math.min(box.right, other.box.right) + 4 >
						Math.max(box.left, other.box.left) &&
					Math.min(box.bottom, other.box.bottom) >
						Math.max(box.top, other.box.top)
				)
					report(`"${name}" runs into "${other.name}"`);
		});
	}
	if (document.documentElement.scrollWidth > window.innerWidth)
		problems.push("the page scrolls sideways");
	return problems;
}

/** Everything wrong with the calendar's layout right now: a day whose number, icon or marks leave its box or touch each other. */
function calendarLayoutProblems(): string[] {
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

function watched(page: Page): Page {
	page.on("pageerror", (error) => {
		throw error;
	});
	return page;
}

/** The switch between a day's puzzles. */
function daySwitch(page: Page): Locator {
	return page.getByRole("navigation", { name: /^Rompecabezas del / });
}

/** The calendar's square of a date, which says everything it shows. */
function calendarDay(page: Page, date: string): Locator {
	return page
		.getByRole("grid")
		.locator("td")
		.filter({
			has: page.locator(`[data-date="${date}"]`),
		})
		.or(page.getByRole("grid").locator(`td[data-date="${date}"]`));
}

function lockedNotice(page: Page): Locator {
	return page.getByText(/^Se abre a la medianoche, al empezar el /);
}

/** What the site shows on every kind of day: one with some of the types, a themed one, one without puzzles, before the first and after the last. */
async function dailyPuzzlesJourney(browser: Browser) {
	const kinds = new Map(
		dates.map((date) => [puzzlesFor(dayOf(date)).map(typeName).join(), date]),
	);
	const empty = dates
		.map((date) => dayOf(date) + 1)
		.find((day) => day < lastDay && !dates.includes(dateOf(day)));
	const days = [
		...new Set([
			firstDay - 1,
			firstDay,
			...[...kinds.values()].map(dayOf),
			...playable.filter((p) => p.theme).map((p) => dayOf(p.date)),
			...(empty === undefined ? [] : [empty]),
			lastDay,
			lastDay + 1,
			lastDay + 400,
		]),
	];
	const visit = async (day: number) => {
		const context = await browser.newContext({ viewport: PHONE });
		const page = watched(await context.newPage());
		await page.clock.setFixedTime(noonOf(day));
		const shown = puzzlesFor(day);
		const isFilled = dates.includes(dateOf(day));
		await page.goto(`${ORIGIN}${BASE}/`);
		const [start] = shown;
		if (start) {
			await page
				.getByRole("heading", {
					name: `Rompecabezas ${isFilled ? "de hoy · " : ""}#${start.id}`,
					exact: true,
				})
				.waitFor();
			await untilCount(
				page.getByLabel("Tablero").getByRole("button"),
				16,
				`the board of ${dateOf(day)}`,
			);
		} else await lockedNotice(page).waitFor();
		expect(
			(await page.getByText(/^Hoy no hay rompecabezas nuevos/).count()) ===
				(start && !isFilled ? 1 : 0),
			`${dateOf(day)} should say so when it has no puzzle of its own, and only then`,
		);
		const names = await daySwitch(page).getByRole("link").allTextContents();
		expect(
			names.join() ===
				(shown.length > 1 ? shown : [])
					.map((p) => `${typeName(p)}, Sin jugar`)
					.join(),
			`${dateOf(day)} should offer its ${shown.length} puzzle(s), got ${names.join(" / ")}`,
		);

		await page.goto(`${ORIGIN}${BASE}/archivo`);
		await page.getByRole("grid").waitFor();
		const open = playable.filter((p) => isOpen(p, day));
		await expectArchiveDays(page, open, day, `on ${dateOf(day)}`);
		const linked = await page
			.locator('main a[href*="/rompecabezas/"]')
			.evaluateAll((links) =>
				links.map((link) => Number(link.getAttribute("href")?.match(/\d+$/))),
			);
		expect(
			linked.every((id) => open.some((p) => p.id === id)),
			`the archive and the calendar should lead to no locked puzzle on ${dateOf(day)}`,
		);
		const random = page.getByRole("button", { name: "Aleatorio" });
		expect(
			(await random.isDisabled()) === (open.length === 0),
			"Aleatorio needs an open puzzle",
		);
		if (open.length > 0) {
			await random.click();
			await page.waitForURL(/\/rompecabezas\/\d+$/);
			await page.getByLabel("Tablero").waitFor();
		}
		await context.close();
	};
	await Promise.all(days.map(visit));
	console.log(
		`✔ ${days.length} kinds of day show their puzzles, or the latest ones before them (${days.map((day) => `${dateOf(day)} ${puzzlesFor(day).length}`).join(", ")})`,
	);
}

/** A built page without its puzzle's number and the files of its month: what is in the puzzle, and the pictures so far. */
function shapeOf(html: string): string {
	return html
		.replace(/<link rel="preload" as="font"[^>]*>/g, "")
		.replace(/(puzzles|kids)-\d{4}-\d{2}-[\w-]+\.json/g, "month")
		.replace(/\d+/g, "0");
}

/** A puzzle whose day has not come opens from nowhere, and its built page says nothing about it. */
async function lockedJourney(browser: Browser) {
	const context = await browser.newContext({ viewport: PHONE });
	const page = watched(await context.newPage());
	const locked = playable.filter((p) => !isOpen(p, lastDay - 1));
	await page.clock.setFixedTime(noonOf(lastDay - 1));
	for (const p of locked)
		for (const query of ["", "?spa"]) {
			await page.goto(`${ORIGIN}${BASE}/rompecabezas/${p.id}${query}`);
			await lockedNotice(page).waitFor();
			await expectMark(page, p);
			await expectTheme(page, p, true);
			expect(
				(await page.getByLabel("Tablero").count()) === 0,
				`#${p.id} should show no board before its day`,
			);
		}
	const shot = await snap(page, "locked.png", "screen");
	// What is asked for in the URL is not one of today's.
	await page.goto(`${ORIGIN}${BASE}/?numero=${locked[0]?.id}`);
	await dailyHeading(page, todayId(lastDay - 1)).waitFor();

	// The number, the month, and whether the tiles are pictograms, are all that a built page tells.
	const shapes = new Map<string, number>();
	for (const p of everyPlayable) {
		const response = await context.request.get(`${ORIGIN}${BASE}${pathOf(p)}`);
		expect(response.ok(), `#${p.id} should have a page of its own`);
		const shape = shapeOf(await response.text());
		shapes.set(`${isKids(p)} ${p.tiles} ${shape}`, p.id);
	}
	const kinds = new Set(everyPlayable.map((p) => `${isKids(p)} ${p.tiles}`))
		.size;
	expect(
		shapes.size === kinds,
		`the built pages should differ in nothing but the number and the month, got ${shapes.size} kinds: #${[...shapes.values()].join(", #")}`,
	);
	console.log(
		`✔ a locked puzzle opens from no link, and no built page gives its puzzle away (${shot})`,
	);
	await context.close();
}

/** Midnight passes with the site open: a locked puzzle opens by itself, a game goes on, and nothing loads again. */
async function midnightJourney(browser: Browser) {
	const opening = puzzlesFor(lastDay)[0] as Puzzle;
	const before = todayId(lastDay - 1);
	const at = async (path: string) => {
		const context = await browser.newContext({ viewport: PHONE });
		const page = watched(await context.newPage());
		await page.clock.install({
			time: midnightOf(lastDay).getTime() - 4000,
		});
		await page.goto(`${ORIGIN}${BASE}${path}`);
		return page;
	};
	const [locked, home, archive] = await Promise.all(
		[`/rompecabezas/${opening.id}`, "/", "/archivo"].map(at),
	);
	if (!locked || !home || !archive) return;
	const date = dateOf(lastDay);
	const checks = [
		async () => {
			await lockedNotice(locked).waitFor();
			const loads = countLoads(locked);
			await locked.getByLabel("Tablero").waitFor();
			expect(loads.count === 0, "opening a puzzle should not load the page");
		},
		async () => {
			await dailyHeading(home, before).waitFor();
			const tiles = home.getByLabel("Tablero").getByRole("button");
			await tiles.first().click();
			await home
				.getByText(`¡Ya se abrieron los del ${dayName(date)}!`)
				.waitFor();
			await dailyHeading(home, before).waitFor();
			expect(
				(await pressed(home.getByLabel("Tablero")).count()) === 1,
				"midnight should not take the board away from the player",
			);
			await home.getByRole("button", { name: "Jugar" }).click();
			await dailyHeading(home, opening.id).waitFor();
		},
		async () => {
			const day = calendarDay(archive, date);
			await day.waitFor();
			expect(
				(await day.getByRole("link").count()) === 0,
				"a day should not open before midnight",
			);
			await day.getByRole("link").waitFor();
			const open = playable.filter((p) => isOpen(p, lastDay));
			await expectArchiveDays(archive, open, lastDay, "after midnight");
		},
	];
	await Promise.all(checks.map((check) => check()));
	for (const page of [locked, home, archive]) await page.context().close();
	console.log("✔ puzzles open at midnight with the page open");
}

/** A player who goes on with a day's puzzles after midnight still wins that day: the page says it is that day's, and the streak agrees. */
async function lateWinJourney(browser: Browser) {
	const date = dates.find(
		(d) => dates.includes(dateOf(dayOf(d) + 1)) && puzzlesFor(dayOf(d))[1],
	);
	if (!date) {
		console.log("· no two days in a row to win late in; not exercised");
		return;
	}
	const day = dayOf(date);
	const [lost, won] = puzzlesFor(day) as [Puzzle, Puzzle];
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = watched(await context.newPage());
	const midnight = midnightOf(day + 1).getTime();
	await page.clock.setFixedTime(midnight - 10 * 60_000);
	await page.goto(`${ORIGIN}${BASE}/`);
	await page.evaluate(
		(entries) => {
			for (const [key, value] of entries) localStorage.setItem(key, value);
		},
		[
			...savedGame(lost, "lost"),
			[
				"conexiones:stats",
				JSON.stringify({
					v: 1,
					played: 5,
					won: 4,
					currentStreak: 0,
					maxStreak: 3,
					lastWonDay: null,
				}),
			] as [string, string],
		],
	);
	await page.goto(`${ORIGIN}${BASE}/?numero=${lost.id}`);
	const dialog = page.getByRole("dialog");
	const next = dialog.getByRole("link", {
		name: `Siguiente: ${typeName(won)}`,
	});
	await next.waitFor();
	await page.clock.setFixedTime(midnight + 2 * 60_000);
	await next.click();
	await page
		.getByRole("heading", { name: `Rompecabezas de hoy · #${won.id}` })
		.waitFor();
	await solveAll(page, won);
	await dialog.waitFor();
	const numbers = (await dialog.locator("dd").allTextContents()).join(" ");
	expect(
		numbers === "6 5 1 3",
		`a win of ${date}'s puzzles just after midnight should count for that day, got ${numbers}`,
	);
	console.log("✔ a win just after midnight counts for the day on the page");
	await context.close();
}

/** A day begins at the player's own midnight, not at one instant for everybody. */
async function timeZoneJourney(browser: Browser) {
	const opening = puzzlesFor(lastDay)[0] as Puzzle;
	// Midnight in Mexico City (UTC-6), already that morning in Madrid and that evening in Kiribati.
	const midnight = Date.parse(`${opening.date}T06:00Z`);
	await Promise.all(
		(
			[
				["America/Mexico_City", false, true],
				["Europe/Madrid", true, true],
				["Pacific/Kiritimati", true, true],
				["Pacific/Pago_Pago", false, false],
			] as const
		).map(async ([timezoneId, before, after]) => {
			const context = await browser.newContext({ viewport: PHONE, timezoneId });
			const page = watched(await context.newPage());
			for (const [instant, isOpen] of [
				[midnight - 1000, before],
				[midnight, after],
			] as const) {
				await page.clock.setFixedTime(instant);
				await page.goto(`${ORIGIN}${BASE}/`);
				await dailyHeading(
					page,
					todayId(isOpen ? lastDay : lastDay - 1),
				).waitFor();
				await page.goto(`${ORIGIN}${BASE}/rompecabezas/${opening.id}`);
				await (isOpen
					? page.getByLabel("Tablero")
					: lockedNotice(page)
				).waitFor();
			}
			await context.close();
		}),
	);
	console.log("✔ a day begins at each player's own midnight (4 time zones)");
}

/** The board that a link swapped took the link with it: the focus goes to the new puzzle's heading, where a screen reader goes on. */
async function untilFocused(page: Page, p: Puzzle, when: string) {
	const heading = page.locator("h1:focus");
	await untilCount(heading, 1, `the focused heading ${when}`);
	expect(
		new RegExp(`#${p.id}$`).test((await heading.textContent()) ?? ""),
		`the focus should be on #${p.id}'s heading ${when}`,
	);
}

/** The day with the most puzzles, from the home page: from one to the next, and back to the first that is not finished. */
async function daySwitchJourney(browser: Browser) {
	const [date] = [...dates].sort(
		(a, b) => puzzlesFor(dayOf(b)).length - puzzlesFor(dayOf(a)).length,
	);
	const day = puzzlesFor(dayOf(date as string));
	const [first, second] = day;
	if (!first || !second) {
		console.log("· no day has two puzzles; the day switch is not exercised");
		return;
	}
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = watched(await context.newPage());
	await page.clock.setSystemTime(noonOf(dayOf(first.date)));
	await page.goto(`${ORIGIN}${BASE}/`);
	await dailyHeading(page, first.id).waitFor();
	const links = daySwitch(page).getByRole("link");
	const current = daySwitch(page).locator("[aria-current]");
	expect(
		(await current.textContent()) === `${typeName(first)}, Sin jugar`,
		"the switch should mark the puzzle on the board",
	);
	for (const [width, text] of [
		[320, 100],
		[360, 100],
		[PHONE.width, 100],
		[320, 125],
		[320, 150],
	] as const) {
		await page.setViewportSize({ width, height: PHONE.height });
		await page.evaluate((text) => {
			document.documentElement.style.fontSize = `${text}%`;
		}, text);
		const boxes = await links.evaluateAll((els) =>
			els.map((el) => {
				const { top, height, right } = el.getBoundingClientRect();
				const cut = el.scrollWidth > el.clientWidth || right > innerWidth;
				return { top, height, cut };
			}),
		);
		const where = `at ${width}px with text at ${text}%, got ${JSON.stringify(boxes)}`;
		expect(
			boxes.every(({ height, cut }) => height >= 44 && !cut),
			`the day's ${day.length} puzzles should be whole ${where}`,
		);
		// With larger letters they can take a second row, and the board's own buttons can be wider than the phone.
		if (text > 125) continue;
		expect(
			boxes.every(({ top }) => top === boxes[0]?.top) &&
				(await page.evaluate(
					() => document.documentElement.scrollWidth <= window.innerWidth,
				)),
			`the day's ${day.length} puzzles should fit in one row ${where}`,
		);
	}
	await page.evaluate(() =>
		document.documentElement.style.removeProperty("font-size"),
	);

	// By keyboard, to the second one and back.
	await links.nth(1).focus();
	await page.keyboard.press("Enter");
	await dailyHeading(page, second.id).waitFor();
	await untilFocused(page, second, "after the switch");
	expect(
		new URL(page.url()).searchParams.get("numero") === String(second.id),
		"the URL should keep the puzzle on the board",
	);
	await links.first().click();
	await dailyHeading(page, first.id).waitFor();
	await solveAll(page, first);
	const dialog = page.getByRole("dialog");
	await dialog
		.getByRole("link", { name: `Siguiente: ${typeName(second)}` })
		.click();
	await dailyHeading(page, second.id).waitFor();
	await untilFocused(page, second, "after `Siguiente`");
	expect(
		(await links.first().textContent()) === `${typeName(first)}, Resuelto`,
		"the switch should say which ones are solved",
	);
	await page.goto(`${ORIGIN}${BASE}/`);
	await dailyHeading(page, second.id).waitFor();
	expect(
		await page.evaluate(() => document.activeElement === document.body),
		"opening the page should not move the focus",
	);
	// The same on the puzzles' own pages.
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${second.id}`);
	await links.first().focus();
	await page.keyboard.press("Enter");
	await page.waitForURL(`${ORIGIN}${BASE}/rompecabezas/${first.id}`);
	// It is finished, so its end screen is what opens.
	await untilCount(
		dialog.locator("h2:focus"),
		1,
		"the end screen's title, focused, on a puzzle's own page",
	);
	console.log(
		`✔ the day's puzzles follow one another, from the first that is not finished (${day.length} on ${date})`,
	);
	await context.close();
}

/** The calendar: every month with puzzles, each day's results, and the theme of the days that have one. */
async function calendarJourney(browser: Browser) {
	const context = await browser.newContext({ viewport: PHONE });
	const page = watched(await context.newPage());
	await page.addInitScript(
		(entries) => {
			for (const [key, value] of entries) localStorage.setItem(key, value);
		},
		playable.flatMap((p, i) =>
			savedGame(
				p,
				(["won", "lost", "playing", "none"] as const)[i % 4] ?? "none",
			),
		),
	);
	const states = ["Resuelto", "Fallido", "En curso", "Sin jugar"];
	// Halfway through, so that there are days on both sides.
	const today = dayOf(dates[Math.floor(dates.length / 2)] as string);
	await page.clock.setFixedTime(noonOf(today));
	const first = monthOf(dates[0] as string);
	const last = monthOf(dates.at(-1) as string);
	await page.goto(`${ORIGIN}${BASE}/archivo?mes=${first}`);
	const previous = page.getByRole("button", { name: "Mes anterior" });
	const next = page.getByRole("button", { name: "Mes siguiente" });
	await page.getByRole("grid", { name: monthName(first) }).waitFor();
	expect(await previous.isDisabled(), "the calendar starts at its first month");
	for (let month = first; month <= last; month = nextMonth(month)) {
		const table = page.getByRole("grid", { name: monthName(month) });
		await table.waitFor();
		for (const date of dates.filter((d) => monthOf(d) === month)) {
			const day = puzzlesFor(dayOf(date));
			const open = dayOf(date) <= today;
			const theme = day.find((p) => p.theme)?.theme ?? themeOfDay(date);
			const cell = calendarDay(page, date);
			const text = await page
				.locator(`[data-date="${date}"]`)
				.getAttribute("aria-label");
			const types = day.map(typeName);
			const expected = [
				longDayName(date) + (dayOf(date) === today ? ", hoy" : ""),
				...(theme ? [`Tema: ${THEMES[theme].name}`] : []),
				...(open
					? day.map(
							(p, i) =>
								`${types[i]}: ${(states[playable.indexOf(p) % 4] as string).toLowerCase()}`,
						)
					: [`Bloqueado hasta ese día: ${types.join(", ").toLowerCase()}`]),
			].join(". ");
			expect(
				text === expected,
				`${date} should read "${expected}", got "${text}"`,
			);
			expect(
				(await cell.locator("[data-result]").count()) === day.length,
				`${date} should show one mark per puzzle`,
			);
		}
		if (month === last) break;
		await next.click();
		await page.waitForURL((url) => url.searchParams.has("mes"));
	}
	expect(
		(await next.isDisabled()) || last < monthOf(dateOf(today)),
		"the calendar ends at its last month",
	);
	await page.reload();
	await page.getByRole("grid", { name: monthName(last) }).waitFor();
	// A month that does not exist is no month: the current one shows.
	for (const wrong of ["2026-13", "2026-1", "2027-00", "nada"]) {
		await page.goto(`${ORIGIN}${BASE}/archivo?mes=${wrong}`);
		await calendarDay(page, dateOf(today)).waitFor();
	}

	// A tap leads to that day's puzzles; today's are on the home page.
	await page.goto(`${ORIGIN}${BASE}/archivo?mes=${first}`);
	await calendarDay(page, dates[0] as string)
		.getByRole("link")
		.click();
	await page.getByRole("heading", { name: /^Rompecabezas #\d+$/ }).waitFor();
	expect(
		puzzlesFor(firstDay).some((p) => page.url().endsWith(`/${p.id}`)),
		"a day should lead to one of its puzzles",
	);
	await page.goto(`${ORIGIN}${BASE}/archivo`);
	await calendarDay(page, dateOf(today)).getByRole("link").click();
	await page.waitForURL(`${ORIGIN}${BASE}/`);
	console.log(
		`✔ the calendar shows every day's results (${monthName(first)} to ${monthName(last)})`,
	);
	await context.close();
}

/** Init script: every place where the archive has been painted, in order, since it was last emptied. A jump or an animation leaves more than one. */
function recordPlaces() {
	const places: number[] = [];
	(window as unknown as PlacesWindow).places = places;
	const look = () => {
		if (document.querySelector("#open-puzzles") && places.at(-1) !== scrollY)
			places.push(scrollY);
		requestAnimationFrame(look);
	};
	look();
}
type PlacesWindow = Window & { places: number[] };

/**
 * The archive opens on today's block, scrolled as little as that takes, in one
 * go and without touching the focus. Once it is open, or when the player comes
 * back to it, it stays where the player left it.
 */
async function archiveOpeningJourney(browser: Browser) {
	const date = dateOf(lastDay);
	const month = monthOf(date);
	const other = dates.map(monthOf).find((m) => m !== month);
	const without = ARCHIVE_FILTERS.find(
		(filter) => !listedUnder[filter].some((p) => p.date === date),
	);
	const open = async (options: Parameters<Browser["newContext"]>[0]) => {
		const context = await browser.newContext(options);
		await context.addInitScript(recordPlaces);
		const page = watched(await context.newPage());
		const block = page.locator(`div:has(> #day-${date})`);
		return {
			page,
			block,
			/** Where the archive is, once it has been left alone for a while, and what it did to get there `from` a place where it was open already. */
			settled: async (from?: number) => {
				await archiveList(page).waitFor();
				await sleep(300);
				return page.evaluate(
					(from) => ({
						y: scrollY,
						places: (window as unknown as PlacesWindow).places
							.splice(0)
							.filter((place) => place !== from),
						focus: document.activeElement?.textContent ?? "",
						isBody: document.activeElement === document.body,
					}),
					from,
				);
			},
			/** A tap that scrolls nothing itself, as `click` would. */
			tap: (target: Locator) =>
				target.evaluate((el) => (el as HTMLElement).click()),
		};
	};
	type Visit = Awaited<ReturnType<typeof open>>;
	const expectStill = async (
		{ settled }: Visit,
		expected: number,
		when: string,
		from?: number,
	) => {
		const { y, places } = await settled(from);
		expect(
			Math.abs(y - expected) <= 1 && places.length <= 1,
			`the archive should stay at ${expected} ${when}, went through ${places.join(", ")} to ${y}`,
		);
	};
	const expectOnToday = async (visit: Visit, how: string, from?: number) => {
		const { y, places, ...focus } = await visit.settled(from);
		const { top, bottom, height } = await visit.block.evaluate((el) => {
			const { top, bottom } = el.getBoundingClientRect();
			return { top, bottom, height: innerHeight };
		});
		const MARGIN = 16;
		const needed = Math.max(0, y + bottom + MARGIN - height);
		expect(
			top >= 0 && Math.abs(y - needed) <= 1,
			`today's block should be in sight, ${how}, after scrolling ${needed}, got ${y} with the block from ${top} to ${bottom} of ${height}`,
		);
		expect(
			places.length === (y === from ? 0 : 1),
			`the archive should be painted in one place only, ${how}, got ${places.join(", ")}`,
		);
		return { y, ...focus };
	};

	const sizes = [
		{ width: 320, height: 568 },
		PHONE,
		// The calendar and today's block both fit.
		{ width: 1280, height: 1400 },
	];
	const visit = async (viewport: (typeof sizes)[number]) => {
		const visit = await open({
			viewport,
			reducedMotion: viewport === PHONE ? "reduce" : "no-preference",
		});
		const { page, tap, settled } = visit;
		const size = `at ${viewport.width}x${viewport.height}`;
		await page.goto(`${ORIGIN}${BASE}/`);
		await dailyHeading(page, todayId(lastDay)).waitFor();
		await page.getByRole("link", { name: "Archivo", exact: true }).click();
		const { y, focus } = await expectOnToday(visit, `from a link ${size}`);
		expect(focus === "Archivo", `the focus should stay on the link ${size}`);
		for (const query of ["", "?spa"]) {
			await page.goto(`${ORIGIN}${BASE}/archivo${query}`);
			const { isBody } = await expectOnToday(visit, `at its address ${size}`);
			expect(isBody, `opening the archive should focus nothing ${size}`);
		}

		// Open, it only goes where the player takes it.
		const chips = page.getByRole("group", { name: "Filtrar rompecabezas" });
		for (const filter of [...ARCHIVE_FILTERS.map(chipFor), "Todos"]) {
			await tap(chips.getByRole("button", { name: filter }));
			await expectStill(visit, y, `after a tap on ${filter} ${size}`);
		}
		const back = other && other < month ? "Mes anterior" : "Mes siguiente";
		const forth = back === "Mes anterior" ? "Mes siguiente" : "Mes anterior";
		if (other) {
			// With its buttons in sight. From further down Chromium scrolls by the week that a month has more, so that nothing moves on the screen.
			await page.evaluate(() => scrollTo(0, 40));
			const { y: near } = await settled();
			for (const step of [back, forth]) {
				await tap(page.getByRole("button", { name: step }));
				await expectStill(visit, near, `after a tap on ${step} ${size}`);
			}
		}

		// Its link opens it again, on today, and back finds what the player left.
		const link = page.getByRole("link", { name: "Archivo", exact: true });
		const changes = [
			chips.getByRole("button", { name: chipFor(without ?? "easy") }),
			...(other ? [page.getByRole("button", { name: back })] : []),
			chips.getByRole("button", { name: "Todos" }),
		];
		for (const change of changes) {
			await tap(change);
			await page.evaluate(() => scrollTo(0, 40));
			const { y: left } = await settled();
			const how = `after a change of month or filter ${size}`;
			await tap(link);
			await visit.block.waitFor();
			await expectOnToday(visit, `from its link ${how}`, left);
			await page.goBack();
			await expectStill(visit, left, `back ${how}`, y);
			await page.goForward();
			await expectStill(visit, y, `forward ${how}`, left);
		}

		// Back from a puzzle, and after a reload, it is where the player left it.
		const last = archiveList(page).getByRole("link").last();
		await last.scrollIntoViewIfNeeded();
		const { y: left } = await settled();
		await tap(last);
		await page.getByLabel("Tablero").waitFor();
		await page.goBack();
		await expectStill(visit, left, `back from a puzzle ${size}`);
		// Every page below comes from the shell, as from the service worker: Pages redirects `/archivo`, and with that a reload loses its place in the history.
		await page.goto(`${ORIGIN}${BASE}/archivo?spa`);
		await last.scrollIntoViewIfNeeded();
		const { y: before } = await settled();
		await page.reload();
		await expectStill(visit, before, `after a reload ${size}`);

		// Without today's block it stays at the top, also when the block comes up later.
		if (without) {
			await page.goto(
				`${ORIGIN}${BASE}/archivo?spa&dificultad=${FILTER_SLUGS[without]}`,
			);
			await expectStill(visit, 0, `with today filtered out ${size}`);
			expect((await visit.block.count()) === 0, `${without} should hide today`);
			await tap(chips.getByRole("button", { name: "Todos" }));
			await visit.block.waitFor();
			await expectStill(visit, 0, `with today back in the list ${size}`);
		}
		if (other) {
			await page.goto(`${ORIGIN}${BASE}/archivo?spa&mes=${other}`);
			await expectStill(visit, 0, `in another month ${size}`);
			await tap(page.getByRole("button", { name: forth }));
			await visit.block.waitFor();
			await expectStill(visit, 0, `on the way to this month ${size}`);
			await tap(
				calendarDay(
					page,
					dates.find((d) => monthOf(d) === month) as string,
				).getByRole("link"),
			);
			await page.getByLabel("Tablero").waitFor();
			await page.goBack();
			await visit.block.waitFor();
			await expectStill(visit, 0, `back from a day of the calendar ${size}`);
			await page.reload();
			await visit.block.waitFor();
			await expectStill(visit, 0, `after reloading that ${size}`);
		}
		await page.context().close();
		return y;
	};
	const scrolled = await Promise.all(sizes.map(visit));
	expect(
		(scrolled[0] as number) > 0 && scrolled.at(-1) === 0,
		`a phone should scroll to today and a tall screen should not, got ${scrolled.join(", ")}`,
	);
	console.log(
		`✔ the archive opens on today's block, once, and stays where the player leaves it (scrolled ${sizes.map(({ width, height }, i) => `${scrolled[i]} at ${width}x${height}`).join(", ")})`,
	);
	if (!without) console.log("· no filter hides today's puzzles; not exercised");
	if (!other) console.log("· every puzzle is in one month; not exercised");
}

/** A month that begins before it has a puzzle: the archive opens on the latest ones, like the home page, and the player can still go to the new month. */
async function monthWithoutPuzzlesJourney(browser: Browser) {
	const latest = monthOf(dateOf(lastDay));
	const empty = nextMonth(latest);
	const today = dayOf(`${empty}-01`);
	const context = await browser.newContext({ viewport: PHONE });
	await context.addInitScript(recordPlaces);
	const page = watched(await context.newPage());
	await page.clock.setFixedTime(noonOf(today));
	const expectMonth = async (month: Month, when: string) => {
		await page.getByRole("grid", { name: monthName(month) }).waitFor();
		await expectArchiveDays(page, playable, today, when, month);
	};
	const link = page.getByRole("link", { name: "Archivo", exact: true });
	await page.goto(`${ORIGIN}${BASE}/`);
	await link.click();
	await expectMonth(latest, `at the start of ${empty}`);
	await sleep(300);
	const places = await page.evaluate(
		() => (window as unknown as PlacesWindow).places,
	);
	expect(
		places.join() === "0",
		`without a block for today the archive should scroll nowhere, got ${places.join(", ")}`,
	);
	await page.getByRole("button", { name: "Mes siguiente" }).click();
	await expectMonth(empty, "in the month that the player chose");
	await page.reload();
	await expectMonth(empty, "in that month after a reload");
	await page.goto(`${ORIGIN}${BASE}/archivo?mes=${empty}`);
	await expectMonth(empty, "in that month at its address");
	await link.click();
	await expectMonth(latest, "opened again");
	console.log(
		`✔ in a month without puzzles the archive opens on the latest ones (${monthName(latest)} on ${dateOf(today)})`,
	);
	await context.close();
}

/** Games and stats saved before puzzles had dates still count: they are in the calendar, also the one of a puzzle that was open and is locked again, and the streak goes on. */
async function oldSavesJourney(browser: Browser) {
	const past = playable.filter((p) => dayOf(p.date) < lastDay);
	const [won, lost] = past;
	const target = puzzlesFor(lastDay)[0] as Puzzle;
	if (!won || !lost) return;
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = watched(await context.newPage());
	const filled = currentDate(playable, lastDay - 1) as string;
	const stats = {
		v: 1,
		played: 9,
		won: 7,
		currentStreak: 4,
		maxStreak: 5,
		lastWonDay: dayOf(filled),
	};
	await page.addInitScript(
		(entries) => {
			for (const [key, value] of entries)
				if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[
			...savedGame(won, "won"),
			...savedGame(lost, "lost"),
			["conexiones:stats", JSON.stringify(stats)] as [string, string],
		],
	);
	for (const [p, state] of [
		[won, "won"],
		[lost, "lost"],
	] as const) {
		await page.goto(`${ORIGIN}${BASE}/archivo?mes=${monthOf(p.date)}`);
		await calendarDay(page, p.date)
			.locator(`[data-result="${state}"]`)
			.first()
			.waitFor();
	}
	// Played before it got its date: locked until then, and its game is there when it opens.
	await page.clock.setFixedTime(noonOf(lastDay - 1));
	await page.goto(`${ORIGIN}${BASE}/`);
	await page.evaluate(
		([key, value]) => localStorage.setItem(key, value),
		savedGame(target, "playing")[0] as [string, string],
	);
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${target.id}`);
	await lockedNotice(page).waitFor();
	await page.goto(`${ORIGIN}${BASE}/archivo?mes=${monthOf(target.date)}`);
	const day = calendarDay(page, target.date);
	await day.locator('[data-result="locked"]').first().waitFor();
	await page.clock.setFixedTime(noonOf(lastDay));
	await comeBack(page);
	await day.locator('[data-result="playing"]').waitFor();

	await page.goto(`${ORIGIN}${BASE}/`);
	await dailyHeading(page, target.id).waitFor();
	await mistakeDots(page, 3).waitFor();
	await solveAll(page, target);
	const shown = page.getByRole("dialog").locator("dd");
	await shown.first().waitFor();
	const numbers = (await shown.allTextContents()).join(" ");
	expect(
		numbers === "10 8 5 5",
		`a win should add to the saved stats and streak, got ${numbers}`,
	);
	console.log("✔ older games and stats are kept, and the streak goes on");
	await context.close();
}

/** One puzzle per theme, light and dark: the icon and name on its page and end screen, the icon and tint of its archive row. */
async function themeJourneys(browser: Browser) {
	const themed = [
		...new Map(playable.map((p) => [p.theme, p])).values(),
	].filter((p): p is Puzzle & { theme: ThemeId } => p.theme !== undefined);
	if (themed.length === 0) {
		console.log("· puzzles/ has no themed puzzle; themes not exercised");
		return;
	}
	for (const colorScheme of ["light", "dark"] as const) {
		const suffix = colorScheme === "dark" ? "-dark" : "";
		const context = await browser.newContext({
			viewport: PHONE,
			deviceScaleFactor: 2,
			colorScheme,
		});
		const page = await context.newPage();
		page.on("pageerror", (error) => {
			throw error;
		});
		const fonts: string[] = [];
		page.on("request", (request) => {
			if (request.resourceType() === "font") fonts.push(request.url());
		});
		const list = archiveList(page);
		const rowOf = (p: Puzzle) =>
			list.getByRole("link", {
				name: new RegExp(`^Rompecabezas #${p.id}(?!\\d)`),
			});
		const background = (p: Puzzle) =>
			rowOf(p).evaluate((el) => getComputedStyle(el).backgroundColor);
		for (const p of themed.toReversed()) {
			await page.goto(archiveOf(p));
			const plain = inMonth(playable, monthOf(p.date)).find((q) => !q.theme);
			await expectTheme(rowOf(p), p, false);
			expect(
				!plain || (await background(p)) !== (await background(plain)),
				`#${p.id}'s row should be tinted`,
			);
		}
		expect(
			fonts.length === 0,
			`the archive should load no font for its theme icons, got ${fonts.join(", ")}`,
		);
		await (themed[0] && rowOf(themed[0]))?.scrollIntoViewIfNeeded();
		const shots = [await snap(page, `archive-themes${suffix}.png`, "screen")];

		for (const p of themed) {
			await page.goto(`${ORIGIN}${BASE}/rompecabezas/${p.id}`);
			await page.getByLabel("Tablero").getByRole("button").first().waitFor();
			await expectMark(page, p);
			await expectTheme(page, p, true);
			const board = await boxOf(page.getByLabel("Tablero"));
			const path = join(EVIDENCE_DIR, `theme-${p.theme}${suffix}.png`);
			// The header alone: a screenshot of the board would give the words away.
			await page.screenshot({
				path,
				clip: { x: 0, y: 0, width: PHONE.width, height: Math.floor(board.y) },
			});
			shots.push(path);
			await page.evaluate(
				(entries) => {
					for (const [key, value] of entries) localStorage.setItem(key, value);
				},
				savedGame(p, "won"),
			);
			await page.reload();
			const dialog = page.getByRole("dialog");
			await dialog.waitFor();
			await expectMark(dialog, p);
			await expectTheme(dialog, p, true);
		}
		await context.close();
		console.log(
			`✔ themes show on the archive row, the puzzle page and the end screen${suffix ? " in dark mode" : ""}: ${themed.map((p) => THEMES[p.theme].name).join(", ")} (${shots.join(", ")})`,
		);
	}
}

/**
 * Nothing in the archive overflows, from a narrow phone to a desktop: the
 * calendar, the filter chips, the days' titles, with and without `Hoy`, and the
 * rows in every status, on every kind of puzzle, with their own texts and with a
 * three-digit number under the longest day, in light and dark mode, where a
 * theme's icon sits on a wider disc.
 */
async function archiveLayoutJourney(browser: Browser) {
	// One puzzle per kind of mark, with and without each theme, takes its turn as today's.
	const samples = [
		...new Map(playable.map((p) => [`${markName(p)} ${p.theme}`, p])).values(),
	];
	const states = Object.keys(ARCHIVE_STATES) as ArchiveState[];
	const runs = states.flatMap((state) =>
		(["light", "dark"] as const).map((colorScheme) => ({ state, colorScheme })),
	);
	await Promise.all(
		runs.map(async ({ state, colorScheme }) => {
			const context = await browser.newContext({
				viewport: { width: 320, height: 700 },
				deviceScaleFactor: 2,
				colorScheme,
			});
			const page = await context.newPage();
			page.on("pageerror", (error) => {
				throw error;
			});
			await page.addInitScript(
				(entries) => {
					for (const [key, value] of entries) localStorage.setItem(key, value);
				},
				playable.flatMap((p) => savedGame(p, state)),
			);
			const list = archiveList(page);
			for (const sample of samples) {
				await page.clock.setFixedTime(noonOf(dayOf(sample.date)));
				await page.goto(`${ORIGIN}${BASE}/archivo`);
				await list
					.getByRole("list", { name: `${longDayName(sample.date)} Hoy` })
					.getByRole("link", {
						name: new RegExp(`^Rompecabezas #${sample.id}(?!\\d)`),
					})
					.waitFor();
				expect(
					(await list
						.getByText(ARCHIVE_STATES[state], { exact: false })
						.count()) ===
						inMonth(playable, monthOf(sample.date)).filter((p) =>
							isOpen(p, dayOf(sample.date)),
						).length,
					`every row should read ${ARCHIVE_STATES[state]}`,
				);
				for (const texts of ["own", "longest"] as const) {
					if (texts === "longest")
						await list.evaluate((all) => {
							for (const link of all.querySelectorAll("ol a")) {
								const number = link.firstElementChild?.firstElementChild;
								if (number) number.textContent = "Rompecabezas #888";
							}
							for (const { firstChild } of all.querySelectorAll("h3"))
								if (firstChild)
									firstChild.textContent = "miércoles 30 de septiembre";
						});
					for (const width of [320, 360, PHONE.width, 768, 1280]) {
						await page.setViewportSize({ width, height: 700 });
						const problems = [
							...(await page.evaluate(archiveLayoutProblems)),
							...(await page.evaluate(calendarLayoutProblems)),
						];
						expect(
							problems.length === 0,
							`the archive should fit at ${width}px in ${colorScheme} mode with #${sample.id} as today's, got:\n  ${problems.join("\n  ")}`,
						);
					}
				}
			}
			await context.close();
		}),
	);
	console.log(
		`✔ no archive row, day title, filter chip or calendar day overflows from 320px up (${states.length} states x ${samples.length} kinds of puzzle, with and without Hoy, three-digit numbers, light and dark)`,
	);
}

/** Everything that does not fit its box right now, by place and length: the words themselves would spoil the puzzle. */
function wordFitProblems(): string[] {
	/** The least room between a word and the edge of its tile; the dashed line of a tip's pair fills it. */
	const ROOM = 2;
	/** The bulb of a tip's pair, ring included: its center from the tile's top right corner, and its radius (`tipLayoutJourney` measures them). */
	const BULB = { right: 3, top: 1, radius: 11 };
	const problems: string[] = [];
	const pen = document
		.createElement("canvas")
		.getContext("2d") as CanvasRenderingContext2D;
	const board = document.querySelector('[aria-label="Tablero"]') as HTMLElement;
	for (const [i, tile] of board.querySelectorAll("[data-word]").entries()) {
		const box = tile.getBoundingClientRect();
		const text = tile.firstElementChild?.firstChild as Text;
		for (const { 0: word, index } of text.data.matchAll(/\S+/g)) {
			const range = document.createRange();
			range.setStart(text, index);
			range.setEnd(text, index + word.length);
			const lines = range.getClientRects().length;
			const at = range.getBoundingClientRect();
			const room = Math.min(
				at.left - box.left,
				box.right - at.right,
				at.top - box.top,
				box.bottom - at.bottom,
			);
			const what = `tile ${i + 1} (${word.length} letters)`;
			if (lines > 1) problems.push(`${what} breaks over ${lines} lines`);
			if (room < ROOM)
				problems.push(`${what} is ${room.toFixed(1)}px from its edge`);
			// From the bulb to the ink: a font leaves room above its letters and glyphs.
			const { fontWeight, fontSize, fontFamily } = getComputedStyle(
				text.parentElement as Element,
			);
			pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
			const drawn = pen.measureText(word.toLocaleUpperCase("es"));
			const inkTop =
				at.top + drawn.fontBoundingBoxAscent - drawn.actualBoundingBoxAscent;
			const toBulb = Math.hypot(
				Math.max(0, box.right - BULB.right - at.right),
				Math.max(0, inkTop - box.top - BULB.top),
			);
			if (toBulb < BULB.radius)
				problems.push(`${what} runs under the bulb of a marked tile`);
		}
	}
	for (const [i, bar] of board
		.querySelectorAll(":scope > div > div")
		.entries()) {
		const box = bar.getBoundingClientRect();
		for (const line of bar.children) {
			const at = line.getBoundingClientRect();
			if (at.top < box.top || at.bottom > box.bottom)
				problems.push(`solved bar ${i + 1} is too short for its text`);
		}
		if (bar.scrollWidth > bar.clientWidth)
			problems.push(`solved bar ${i + 1} is too narrow for its text`);
		// It grows with its text only for players who set letters or lines wider apart.
		if (box.height > (innerWidth < 640 ? 64 : 80))
			problems.push(`solved bar ${i + 1} is taller than a tile`);
	}
	for (const box of document.querySelectorAll("dialog > div, dialog li"))
		if (box.scrollWidth > box.clientWidth)
			problems.push(`the end screen's ${box.tagName} is too narrow`);
	return problems;
}

/** Every word of every puzzle stays in its tile, on one line, and so do the solved bars and the end screen. */
async function wordFitJourney(browser: Browser) {
	const widths = [320, 360, PHONE.width, 640];
	const problems: string[] = [];
	await Promise.all(
		(["none", "won"] as const).map(async (state) => {
			const context = await browser.newContext({ reducedMotion: "reduce" });
			await context.addInitScript(
				(entries) => {
					for (const [key, value] of entries) localStorage.setItem(key, value);
				},
				everyPlayable.flatMap((p) => savedGame(p, state)),
			);
			const queue = [...everyPlayable];
			const visitAll = async () => {
				const page = await context.newPage();
				for (let p = queue.shift(); p; p = queue.shift()) {
					await page.goto(`${ORIGIN}${BASE}${pathOf(p)}`);
					const board = page.getByLabel("Tablero");
					if (state === "won") await page.getByRole("dialog").waitFor();
					await untilCount(
						board.locator(state === "won" ? "> div" : "[data-word]"),
						state === "won" ? 4 : 16,
						`the board of #${p.id}`,
					);
					for (const width of widths) {
						await page.setViewportSize({ width, height: PHONE.height });
						for (const problem of await page.evaluate(wordFitProblems))
							problems.push(`#${p.id} at ${width}px: ${problem}`);
					}
				}
			};
			await Promise.all([visitAll(), visitAll(), visitAll()]);
			await context.close();
		}),
	);
	expect(
		problems.length === 0,
		`every word should fit, got ${problems.length} problem(s):\n  ${problems.join("\n  ")}`,
	);
	console.log(
		`✔ every word fits its tile, its solved bar and the end screen (${everyPlayable.length} puzzles at ${widths.join(", ")}px)`,
	);
}

/** After `generate --replace-all` a number can hold a new puzzle: the old one's save must not count as played. */
async function replacedPuzzleJourney(browser: Browser) {
	const [saved] = savedGame(other, "won");
	if (other === puzzle || !saved) {
		console.log("· one playable puzzle; replaced-puzzle journey not exercised");
		return;
	}
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	// Another puzzle's finished game under this puzzle's number, seeded once.
	await page.addInitScript(
		([key, value]) => {
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[`conexiones:puzzle:${puzzle.id}`, saved[1]] as const,
	);
	await page.goto(archiveOf(puzzle));
	await page
		.getByRole("link", {
			name: new RegExp(`^Rompecabezas #${puzzle.id}(?!\\d)`),
		})
		.getByText(ARCHIVE_STATES.none)
		.waitFor();
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	const board = page.getByLabel("Tablero");
	await untilCount(
		board.getByRole("button"),
		16,
		"the replaced puzzle's board",
	);
	await solveAll(page, puzzle);
	const played = page
		.getByRole("dialog")
		.locator("div", { has: page.getByText("Jugados", { exact: true }) })
		.last()
		.locator("dd");
	await played.waitFor();
	expect(
		(await played.textContent()) === "1",
		`winning a replaced puzzle should count, got Jugados ${await played.textContent()}`,
	);
	console.log("✔ a replaced puzzle starts fresh and counts in the stats");
	await context.close();
}

/** An app left open overnight shows the new day's puzzle when the player comes back to it, without loading again. */
async function resumedAppJourney(browser: Browser) {
	const context = await browser.newContext({ viewport: PHONE });
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	const day = lastDay - 1;
	await page.clock.setFixedTime(noonOf(day));
	await page.goto(`${ORIGIN}${BASE}/`);
	await dailyHeading(page, todayId(day)).waitFor();
	await page.clock.setFixedTime(noonOf(day + 1));
	await comeBack(page);
	await dailyHeading(page, todayId(day + 1)).waitFor();
	console.log("✔ an app left open shows the next day's puzzle");
	await context.close();
}

/** The home page with this puzzle on the board, whether it is today's or the latest there is. */
function dailyHeading(page: Page, id: number | undefined): Locator {
	return page.getByRole("heading", {
		name: new RegExp(`^Rompecabezas (de hoy · )?#${id}$`),
	});
}

/** The page goes out of view and back, as when the player switches apps. */
async function comeBack(page: Page) {
	await setVisibility(page, "hidden");
	await setVisibility(page, "visible");
}

async function setVisibility(page: Page, value: DocumentVisibilityState) {
	await page.evaluate((value) => {
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value,
		});
		document.dispatchEvent(new Event("visibilitychange"));
	}, value);
}

/** With prefers-reduced-motion the same solve happens with no movement at all. */
async function reducedMotionJourney(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	const board = page.getByLabel("Tablero");
	const tiles = board.getByRole("button");
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${other.id}`);
	await tiles.first().waitFor();
	const [first] = other.groups;
	for (const word of first.words)
		await board.getByRole("button", { name: word, exact: true }).click();
	await page.getByRole("button", { name: "Enviar" }).click();
	await page.getByText(first.category, { exact: true }).first().waitFor();
	expect((await tiles.count()) === 12, "reduced motion still solves the group");
	const motion = await page.evaluate(
		() =>
			document
				.getAnimations()
				.filter((a) => a.id === "flip" || a instanceof CSSAnimation).length,
	);
	expect(motion === 0, `reduced motion should start no moves, found ${motion}`);
	const bar = await boxOf(board.locator("> div").first());
	expect(
		Math.abs(bar.y - (await boxOf(board)).y) < 2,
		"the bar should appear in the first row without animating",
	);
	console.log("✔ reduced motion skips the choreography");
	await context.close();
}

function tipButton(page: Page): Locator {
	return page.getByRole("button", { name: /^Pista,/ });
}

function tipItems(page: Page): Locator {
	return page.getByRole("list", { name: "Pistas" }).getByRole("listitem");
}

/** Asks for a tip, and waits until the buttons under the board work again: a test is quicker than any player. */
async function takeTip(page: Page) {
	await tipButton(page).click();
	await sleep(GUARD_OVER_MS);
}

/** The tiles a tip marks. */
function markedTiles(page: Page): Locator {
	return page.getByLabel("Tablero").locator("[data-word]:has([data-tip-mark])");
}

/** Everything the page says about tips: how many are left, on the button's face and in its name, and the ones in sight. */
async function expectTips(page: Page, left: number, texts: RegExp[]) {
	const name =
		left === 0
			? "Pista, no quedan"
			: left === 1
				? "Pista, queda 1"
				: `Pista, quedan ${left}`;
	await page.getByRole("button", { name, exact: true }).waitFor();
	const face = (
		await tipButton(page).locator("[aria-hidden]").last().innerText()
	).trim();
	expect(face === `Pista · ${left}`, `the button should count, got ${face}`);
	// While a group turns into its bar, every control is off.
	await untilCount(
		tipButton(page).and(
			page.locator(
				left === 0 ? "[aria-disabled]" : "button:not([aria-disabled])",
			),
		),
		1,
		`Pista, ${left === 0 ? "off" : "on"} with ${left} left,`,
	);
	await untilCount(tipItems(page), texts.length, "the tips in sight");
	const shown = await tipItems(page).allTextContents();
	expect(
		texts.every((text, i) => text.test(shown[i] ?? "")),
		`tip ${texts.findIndex((text, i) => !text.test(shown[i] ?? "")) + 1} in sight should be another one`,
	);
}

function literally(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clueText(group: Group): RegExp {
	return new RegExp(`^${literally(group.clue)}$`);
}

function categoryText(group: Group): RegExp {
	return new RegExp(`^Busca el grupo «${literally(group.category)}»\\.$`);
}

/** The pair names its two entries for screen readers only. */
function pairText(p: Puzzle, group: Group): RegExp {
	const labels = pictogramLabels(p);
	const names = tipPair(p, group).map((word) => labels?.[word] ?? word);
	const text = labels
		? "Los dos pictogramas marcados van juntos"
		: "Las dos palabras marcadas van juntas";
	return new RegExp(`^${text}: ${literally(names.join(", "))}\\.$`);
}

/** Exactly the pair is marked, and the marks say so to a screen reader. */
async function expectPair(page: Page, p: Puzzle, group: Group) {
	const pair = tipPair(p, group);
	await untilCount(markedTiles(page), 2, "the marked tiles");
	const marked = await markedTiles(page).evaluateAll((tiles) =>
		tiles.map((tile) => ({
			word: (tile as HTMLElement).dataset.word as string,
			says: document.getElementById(tile.getAttribute("aria-describedby") ?? "")
				?.textContent,
		})),
	);
	expect(
		marked.every(
			({ word, says }) =>
				pair.includes(word) && pairText(p, group).test(says ?? ""),
		),
		"the two marked tiles should be the pair, described by the tip",
	);
}

async function solveGroup(page: Page, p: Puzzle, group: Group) {
	const labels = pictogramLabels(p);
	const board = page.getByLabel("Tablero");
	const deselect = page.getByRole("button", { name: "Deseleccionar todo" });
	if (await deselect.isEnabled()) await deselect.click();
	for (const word of group.words)
		await board
			.getByRole("button", { name: labels?.[word] ?? word, exact: true })
			.click();
	await page.getByRole("button", { name: "Enviar" }).click();
	await board.locator("> div", { hasText: group.category }).first().waitFor();
}

/** The end screen and the shared text say how many tips were used, and only that. */
async function expectTipsUsed(page: Page, count: number) {
	const line = `Pistas usadas: ${count}`;
	const dialog = page.getByRole("dialog");
	await dialog.getByText(line, { exact: true }).waitFor();
	await dialog.getByRole("button", { name: "Compartir" }).click();
	await page.getByText("Resultado copiado", { exact: true }).waitFor();
	const shared = await page.evaluate(() => navigator.clipboard.readText());
	expect(
		new RegExp(
			`^Conexiones #\\d+( · Pictogramas)?\\nDificultad: [a-zá-ú]+\\n${line}\\n([🟨🟩🟦🟪]{4}\\n)+https://\\S+$`,
			"u",
		).test(shared),
		`the shared text should say "${line}" after the tier, got ${JSON.stringify(shared)}`,
	);
}

function mistakeDots(page: Page, left: number): Locator {
	return page.getByRole("img", { name: `${left} de 4`, exact: true });
}

/** The three tips in order on one group, with the keyboard and with taps, kept over a reload until the group is solved. */
async function tipsJourney(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		permissions: ["clipboard-read", "clipboard-write"],
	});
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	const board = page.getByLabel("Tablero");
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await expectTips(page, 3, []);
	const region = page.locator('[aria-live="polite"]:empty');
	expect(
		(await region.count()) === 1,
		"an empty live region should wait for the first tip",
	);
	const before = await boxOf(tipButton(page));

	// A double tap gives one tip.
	await tipButton(page).dblclick();
	await expectTips(page, 2, [clueText(yellow)]);
	expect(
		(await page
			.locator('[aria-live="polite"]')
			.filter({ has: page.getByRole("list", { name: "Pistas" }) })
			.count()) === 1,
		"the tips should be in a polite live region",
	);
	expect(
		(await markedTiles(page).count()) === 0,
		"the first tip should mark no tile",
	);

	// The pair, with the keyboard. The marks are not a selection, and a selected tile keeps its mark.
	await sleep(GUARD_OVER_MS);
	await tipButton(page).focus();
	await page.keyboard.press("Enter");
	await expectTips(page, 1, [clueText(yellow), pairText(puzzle, yellow)]);
	await expectPair(page, puzzle, yellow);
	expect(
		(await pressed(board).count()) === 0,
		"marking the pair should select nothing",
	);
	await markedTiles(page).first().click();
	expect(
		(await pressed(board).count()) === 1 &&
			(await markedTiles(page).count()) === 2,
		"a selected tile should keep its mark",
	);

	await sleep(GUARD_OVER_MS);
	await tipButton(page).focus();
	await page.keyboard.press("Space");
	const all = [
		clueText(yellow),
		pairText(puzzle, yellow),
		categoryText(yellow),
	];
	await expectTips(page, 0, all);
	await expectPair(page, puzzle, yellow);
	expect(await mistakeDots(page, 4).isVisible(), "tips should cost no mistake");
	const after = await boxOf(tipButton(page));
	expect(
		before.x === after.x && before.y === after.y,
		"no button should move when a tip opens",
	);

	await page.reload();
	await expectTips(page, 0, all);
	await expectPair(page, puzzle, yellow);
	await page.goto(archiveOf(puzzle));
	await page
		.getByRole("link", {
			name: new RegExp(`^Rompecabezas #${puzzle.id}(?!\\d)`),
		})
		.getByText(ARCHIVE_STATES.playing)
		.waitFor();
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await expectTips(page, 0, all);

	await solveGroup(page, puzzle, yellow);
	await expectTips(page, 0, []);
	expect(
		(await markedTiles(page).count()) === 0,
		"the marks should go with their group",
	);
	for (const group of [green, blue, purple])
		await solveGroup(page, puzzle, group);
	await page
		.getByRole("dialog")
		.getByRole("heading", { name: "¡Perfecto!" })
		.waitFor();
	await expectTipsUsed(page, 3);
	console.log(
		"✔ three tips, in order, by tap and keyboard, kept over a reload, counted at the end",
	);
	await context.close();
}

/** A page that stops for a moment does not turn a double tap into two tips. */
async function frozenTipJourney(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		hasTouch: true,
		reducedMotion: "reduce",
	});
	const page = watched(await context.newPage());
	const start = noonOf(lastDay).getTime();
	await page.clock.install({ time: start });
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await expectTips(page, 3, []);
	await page.clock.pauseAt(start + 3_600_000);
	const tips = [clueText(yellow), pairText(puzzle, yellow)];
	for (const [i, press] of [
		() => tipButton(page).tap(),
		() => tipButton(page).press("Enter"),
	].entries()) {
		await press();
		// The page did nothing meanwhile: its clock says that the second one is late, and it is not.
		await page.clock.fastForward(2 * TIP_GUARD_MS);
		await press();
		await settle(page);
		await expectTips(page, 2 - i, tips.slice(0, i + 1));
		await page.clock.runFor(TIP_GUARD_MS);
	}
	await context.close();
	console.log(
		"✔ a second tap or key on `Pista` that waited for a frozen page costs no tip",
	);
}

/** With very large letters the buttons are one under the other, and the page scrolls to a new tip: the second tap of a double tap lands on another button. It does nothing there, and a tap after that does. */
async function tipThenButtonJourney(browser: Browser) {
	/** Not `Mezclar`: the page is not always long enough for it to get there. */
	const targets = ["Deseleccionar todo", "Enviar"] as const;
	const almost = [...yellow.words.slice(0, 3), puzzle.groups[1].words[0]];
	const play = async (width: number, height: number, text: number) => {
		const where = `at ${width}x${height} with text at ${text}%`;
		/** A page with four tiles selected and `Pista` at this height of the screen. */
		const ready = async (y: number) => {
			const context = await browser.newContext({
				viewport: { width, height },
				hasTouch: true,
				reducedMotion: "reduce",
			});
			const page = watched(await context.newPage());
			const start = noonOf(lastDay).getTime();
			await page.clock.install({ time: start });
			await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
			await expectTips(page, 3, []);
			await page.evaluate((text) => {
				document.documentElement.style.fontSize = `${text}%`;
			}, text);
			const board = page.getByLabel("Tablero");
			for (const word of almost)
				await board.locator(`[data-word="${word}"]`).tap();
			await untilCount(pressed(board), 4, "the selected tiles");
			await page.clock.pauseAt(start + 3_600_000);
			const middle = async (name: string) => {
				const box = await boxOf(
					name === "Pista"
						? tipButton(page)
						: page.getByRole("button", { name, exact: true }),
				);
				return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
			};
			await page.evaluate(
				(by) => scrollBy(0, by),
				(await middle("Pista")).y - y,
			);
			const at = await middle("Pista");
			expect(
				Math.abs(at.y - y) < 2,
				`the test needs \`Pista\` at ${y} ${where}, got ${at.y}`,
			);
			const order = () =>
				board
					.locator("[data-word]")
					.evaluateAll((els) =>
						els.map((el) => (el as HTMLElement).dataset.word).join(),
					);
			const before = await order();
			/** Whether each button has done what it does. */
			const done = async () => {
				await settle(page);
				return {
					Mezclar: (await order()) !== before,
					"Deseleccionar todo": (await pressed(board).count()) === 0,
					Enviar: await mistakeDots(page, 3).isVisible(),
				};
			};
			const expectNothing = async (when: string) => {
				const what = Object.entries(await done()).filter(([, is]) => is);
				expect(
					what.length === 0,
					`${when} should press nothing ${where}, but it pressed ${what.map(([name]) => name).join()}`,
				);
				await expectTips(page, 2, [clueText(yellow)]);
			};
			return { page, at, middle, done, expectNothing };
		};

		// Wherever `Pista` was, the tip is at the bottom afterwards, and so the buttons are always in the same place.
		const first = await ready(height * 0.7);
		await first.page.touchscreen.tap(first.at.x, first.at.y);
		await expectTips(first.page, 2, [clueText(yellow)]);
		const places = await Promise.all(targets.map(first.middle));
		await first.page.context().close();

		await Promise.all(
			targets.map(async (name, i) => {
				const { page, at, done, expectNothing } = await ready(
					places[i]?.y as number,
				);
				const tap = () => page.touchscreen.tap(at.x, at.y);
				await tap();
				await page.clock.runFor(150);
				expect(
					await page
						.getByRole("button", { name, exact: true })
						.evaluate(
							(el, { x, y }) => el.contains(document.elementFromPoint(x, y)),
							at,
						),
					`the test needs ${name} under the finger ${where}`,
				);
				await tap();
				await expectNothing(`a double tap on \`Pista\` over ${name}`);
				await page.clock.runFor(TIP_GUARD_MS - 151);
				await tap();
				await expectNothing(`a third tap over ${name}`);
				await page.clock.runFor(1);
				await tap();
				expect((await done())[name], `${name} should work again ${where}`);
				await page.context().close();
			}),
		);

		const { page, done, expectNothing } = await ready(height * 0.7);
		await tipButton(page).focus();
		await page.keyboard.press("Enter");
		for (const name of ["Mezclar", ...targets]) {
			await page.keyboard.press("ArrowRight");
			await untilFocusOn(
				page.getByRole("button", { name, exact: true }),
				"after a tip",
			);
			await page.keyboard.press("Enter");
			await expectNothing(`a key on ${name} right after a tip`);
		}
		await page.clock.runFor(TIP_GUARD_MS);
		await page.keyboard.press("Enter");
		expect((await done()).Enviar, `a later key should send it ${where}`);
		await page.context().close();
	};
	await Promise.all([play(390, 664, 200), play(320, 568, 175)]);
	console.log(
		"✔ with large letters a double tap on `Pista` presses no other button, and a later tap or key does",
	);
}

/** Each tip is about the easiest group left, on a pictogram puzzle when there is one, in dark mode. */
async function tipsAcrossGroupsJourney(browser: Browser) {
	const p = pictogram ?? other;
	const [first, second, third, fourth] = p.groups;
	const context = await browser.newContext({
		viewport: PHONE,
		colorScheme: "dark",
		permissions: ["clipboard-read", "clipboard-write"],
	});
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${p.id}`);
	await expectTips(page, 3, []);
	await takeTip(page);
	await expectTips(page, 2, [clueText(first)]);
	// Another group solved: the tip stays. Its own: the tip goes, and the next one is about the third group.
	await solveGroup(page, p, second);
	await expectTips(page, 2, [clueText(first)]);
	await solveGroup(page, p, first);
	await expectTips(page, 2, []);
	await takeTip(page);
	await expectTips(page, 1, [pairText(p, third)]);
	await expectPair(page, p, third);
	await solveGroup(page, p, third);
	await expectTips(page, 1, []);
	await takeTip(page);
	await expectTips(page, 0, [categoryText(fourth)]);
	await solveGroup(page, p, fourth);
	await page.getByRole("dialog").waitFor();
	await expectTips(page, 0, []);
	await expectTipsUsed(page, 3);
	console.log(`✔ tips follow the easiest group left (#${p.id})`);
	await context.close();
}

/** A game saved before tips existed goes on where it was, on a themed puzzle when there is one, without motion, and its tip counts on a loss. */
async function oldSaveTipJourney(browser: Browser) {
	const p = playable.find(({ theme }) => theme) ?? other;
	const [first] = p.groups;
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
		permissions: ["clipboard-read", "clipboard-write"],
	});
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	const key = `conexiones:puzzle:${p.id}`;
	const [lost] = savedGame(p, "lost") as [[string, string]];
	const wrong: string[][] = JSON.parse(lost[1]).guesses;
	const old = { v: 1, order: p.words, guesses: wrong.slice(0, 3) };
	await page.addInitScript(
		([key, value]) => {
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[key, JSON.stringify({ ...old, recorded: false })] as const,
	);
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${p.id}`);
	await mistakeDots(page, 1).waitFor();
	await expectTips(page, 3, []);
	await tipButton(page).click();
	await expectTips(page, 2, [clueText(first)]);
	const motion = await page.evaluate(
		() =>
			document.getAnimations().filter((a) => a instanceof CSSAnimation).length,
	);
	expect(motion === 0, `a tip should not move, found ${motion} animation(s)`);
	await sleep(GUARD_OVER_MS);

	const labels = pictogramLabels(p);
	for (const word of wrong[3] as string[])
		await page
			.getByLabel("Tablero")
			.getByRole("button", { name: labels?.[word] ?? word, exact: true })
			.click();
	await page.getByRole("button", { name: "Enviar" }).click();
	await endButton(page).click();
	await page
		.getByRole("dialog")
		.getByRole("heading", { name: "La próxima vez será" })
		.waitFor();
	await untilCount(tipItems(page), 0, "the tips of a finished game");
	expect(await tipButton(page).isDisabled(), "a finished game gives no tips");
	await expectTipsUsed(page, 1);
	console.log(`✔ a game saved before tips goes on and can use them (#${p.id})`);
	await context.close();
}

/** From 320 px up, with tips open and marks on the right edge: buttons whole and easy to tap, nothing sideways, the bulb where `wordFitProblems` expects it. */
async function tipLayoutJourney(browser: Browser) {
	const pair = tipPair(puzzle, yellow);
	const rest = puzzle.words.filter((word) => !pair.includes(word));
	// Both marked tiles in the last column, the first of them in the top row.
	const order = [
		...rest.slice(0, 3),
		pair[0],
		...rest.slice(3, 6),
		pair[1],
		...rest.slice(6),
	];
	const shots: string[] = [];
	for (const colorScheme of ["light", "dark"] as const) {
		const context = await browser.newContext({
			viewport: { width: 320, height: 568 },
			deviceScaleFactor: 2,
			colorScheme,
			reducedMotion: "reduce",
		});
		const page = await context.newPage();
		await page.addInitScript(
			([key, value]) => localStorage.setItem(key, value),
			[
				`conexiones:puzzle:${puzzle.id}`,
				JSON.stringify({
					v: 1,
					order,
					guesses: [],
					tips: ["yellow", "yellow"],
					recorded: false,
				}),
			] as const,
		);
		await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
		await expectPair(page, puzzle, yellow);
		await tipButton(page).click();
		await untilCount(tipItems(page), 3, "the tips in sight");
		const last = await boxOf(tipItems(page).last());
		expect(
			last.y >= 0 && last.y + last.height <= 568,
			"a new tip should be scrolled into view",
		);
		for (const [width, text] of [
			[320, 125],
			[320, 150],
			[320, 200],
			[360, 200],
			[320, 100],
			[360, 100],
			[PHONE.width, 100],
			[640, 100],
		] as const) {
			await page.setViewportSize({ width, height: PHONE.height });
			await page.evaluate((text) => {
				document.documentElement.style.fontSize = `${text}%`;
			}, text);
			const where = `at ${width}px with text at ${text}%`;
			const boxes = [
				await boxOf(tipButton(page)),
				...(await Promise.all(
					["Mezclar", "Deseleccionar todo", "Enviar"].map((name) =>
						boxOf(page.getByRole("button", { name, exact: true })),
					),
				)),
			];
			for (const [i, a] of boxes.entries()) {
				// The ring needs 5px beside it. Only at 200% does the longest text take two lines.
				expect(
					a.height >= 40 &&
						a.height < (text === 200 ? 130 : text / 2) &&
						a.x >= 5 &&
						a.x + a.width <= width - 5,
					`button ${i + 1} should be whole ${where}, got ${JSON.stringify(a)}`,
				);
				for (const b of boxes.slice(i + 1))
					expect(
						a.x + a.width + 8 <= b.x ||
							b.x + b.width + 8 <= a.x ||
							a.y + a.height + 8 <= b.y ||
							b.y + b.height + 8 <= a.y,
						`buttons should be 8px apart ${where}`,
					);
			}
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= window.innerWidth,
				),
				`the page should not scroll sideways ${where}`,
			);
			if (text !== 100) continue;
			const marks = await markedTiles(page).evaluateAll((tiles) =>
				tiles.map((tile) => {
					const box = tile.getBoundingClientRect();
					const bulb = tile
						.querySelector("[data-tip-mark] > span")
						?.getBoundingClientRect() as DOMRect;
					return {
						fromRight: box.right - (bulb.left + bulb.right) / 2,
						fromTop: (bulb.top + bulb.bottom) / 2 - box.top,
						// The ring is painted 2px outside the disc.
						radius: bulb.width / 2 + 2,
						edge: bulb.right + 2,
						line: getComputedStyle(
							tile.querySelector("[data-tip-mark]") as Element,
						).borderTopStyle,
					};
				}),
			);
			expect(
				marks.every(
					({ fromRight, fromTop, radius, edge, line }) =>
						Math.abs(fromRight - 3) < 0.6 &&
						Math.abs(fromTop - 1) < 0.6 &&
						radius <= 11 &&
						edge <= width &&
						line === "dashed",
				),
				`the marks should be dashed, on the screen and in the corner the words keep free at ${width}px, got ${JSON.stringify(marks)}`,
			);
		}
		await page.setViewportSize({ width: 320, height: 720 });
		const path = join(EVIDENCE_DIR, `tips-320-${colorScheme}.png`);
		await page.screenshot({ path, fullPage: true });
		shots.push(path);
		await context.close();
	}
	console.log(
		`✔ the tips and the buttons fit from 320px up, also with large letters (${shots.join(", ")})`,
	);
}

/** One switch for the win sound: when it plays, when it does not, and that the choice is kept. Reduced motion does not mute it. */
async function winSoundJourney(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	await context.addInitScript(recordAudio);
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	const dialog = page.getByRole("dialog");
	const open = async (p: Puzzle) => {
		await page.goto(`${ORIGIN}${BASE}/rompecabezas/${p.id}`);
		await page.getByLabel("Tablero").waitFor();
	};
	const expectSwitch = async (on: boolean, when: string) => {
		for (const each of await soundSwitch(page).all())
			expect(
				(await each.getAttribute("aria-checked")) === String(on),
				`the switch should be ${on ? "on" : "off"} ${when}`,
			);
	};
	/** Long enough for a sound that should not play to give itself away. */
	const listen = () => sleep(400);

	await open(puzzle);
	await expectSwitch(true, "on a first visit");
	await solveAll(page, puzzle);
	await dialog.waitFor();
	await untilPlayed(page);
	await listen();
	await expectSounds(page, 1, "a win under reduced motion");
	await until(
		page,
		() =>
			(window as unknown as AudioWindow).audioLog.contexts.every(
				(c) => c.state === "closed",
			),
		"the audio device to be given back after the sound",
	);

	await page.reload();
	await dialog.waitFor();
	await listen();
	await expectSounds(page, 0, "reloading a solved puzzle");

	// Off from the end screen; it stays off after a reload and on another puzzle.
	await soundSwitch(dialog).click();
	await expectSwitch(false, "after turning it off");
	await page.reload();
	await dialog.waitFor();
	await until(
		page,
		() =>
			document
				.querySelector('dialog [role="switch"]')
				?.getAttribute("aria-checked") === "false",
		"the switch to stay off after a reload",
	);
	await listen();
	await expectSounds(page, 0, "turning the sound off");
	if (other !== puzzle) {
		await open(other);
		await solveAll(page, other);
		await dialog.waitFor();
		await listen();
		await expectSounds(page, 0, "a win with the sound off");
	}

	// On again, from the menu and with the keyboard: it plays as a sample, once.
	await dialog.getByRole("button", { name: "Ver tablero" }).click();
	await openMenu(page);
	await untilFocusOn(soundItem(page), "when the menu opens");
	await page.keyboard.press("Space");
	await soundItem(page)
		.and(page.getByRole("menuitemcheckbox", { checked: true }))
		.waitFor();
	await page.keyboard.press("Escape");
	await untilPlayed(page);
	await listen();
	await expectSounds(page, 1, "turning the sound on");
	await page.reload();
	await dialog.waitFor();
	await listen();
	await expectSwitch(true, "after a reload");
	await expectSounds(page, 0, "reloading with the sound on");
	await dialog
		.getByRole("list", { name: "Intentos" })
		.getByRole("listitem")
		.first()
		.waitFor();
	console.log(
		"✔ the win sound plays once on a win and as the switch's sample, never on a reload or with the switch off",
	);
	await context.close();
}

/** The menu of every page has the sound's switch. One tap turns it over, for both sections, and a reload keeps it. */
async function soundInMenuJourney(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	await context.addInitScript(recordAudio);
	const page = watched(await context.newPage());
	/** Waits for that state in the menu of a page, leaves it open, and returns what the icon shows next to the speaker. */
	const drawing = async (on: boolean, where: string, tab = page) => {
		await openMenu(tab);
		await soundItem(tab)
			.and(tab.getByRole("menuitemcheckbox", { checked: on }))
			.waitFor({ timeout: 5000 });
		expect(
			(await soundSwitch(tab).count()) === 0,
			`the menu should have the only switch ${where}`,
		);
		return soundItem(tab).locator("path").nth(1).getAttribute("d");
	};
	const urls = [
		"/",
		`/rompecabezas/${puzzle.id}`,
		"/archivo",
		"/ninos/dias",
		"/ninos",
	];
	for (const url of urls) {
		await page.goto(`${ORIGIN}${BASE}${url}`);
		await drawing(true, `on ${url}`);
	}

	// Off in the kids section: off in the ordinary game too, there and after a reload.
	const waves = await drawing(true, "before a tap");
	await soundItem(page).click();
	const cross = await drawing(false, "after a tap, with the menu still open,");
	expect(waves !== cross, "the icon should show whether the sound is on");
	await page.keyboard.press("Escape");
	await page
		.getByRole("banner")
		.getByRole("link", { name: "Conexiones" })
		.click();
	await page.getByLabel("Tablero").waitFor();
	await drawing(false, "in the ordinary game");
	await page.reload();
	await page.getByLabel("Tablero").waitFor();
	expect(
		(await drawing(false, "after a reload")) === cross,
		"the icon should be crossed out after a reload",
	);
	await expectSounds(page, 0, "turning the sound off");

	// And on again from there, with its sample.
	await soundItem(page).click();
	await drawing(true, "after another tap");
	await untilPlayed(page);
	await page.keyboard.press("Escape");
	await kidsIcon(page).click();
	await page
		.getByRole("banner")
		.getByRole("link", { name: "Días", exact: true })
		.waitFor();
	await drawing(true, "back in the kids section");
	await expectSounds(page, 1, "turning the sound on in the menu");
	await page.reload();
	await drawing(true, "after a reload with the sound on");
	await expectSounds(page, 0, "a reload with the sound on");

	// Another open tab follows without a reload: a win there stays quiet.
	const tab = watched(await context.newPage());
	await tab.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await tab.getByLabel("Tablero").waitFor();
	await drawing(true, "in another tab", tab);
	await soundItem(page).click();
	await drawing(false, "in another tab that was open", tab);
	await tab.keyboard.press("Escape");
	await solveAll(tab, puzzle);
	await tab.getByRole("dialog").waitFor();
	await sleep(400);
	await expectSounds(tab, 0, "a win after another tab turned the sound off");
	console.log(
		`✔ the sound switch is in the menu of every page (${urls.length}), one for both sections`,
	);
	await context.close();
}

/** A browser without audio, or that refuses it, plays the whole game with a clean console. */
async function brokenAudioJourney(browser: Browser) {
	const breakages: [string, () => void][] = [
		[
			"no Web Audio",
			() => {
				Reflect.deleteProperty(window, "AudioContext");
			},
		],
		[
			"no audio device",
			() => {
				window.AudioContext = class extends AudioContext {
					constructor() {
						super();
						throw new DOMException("no device", "NotSupportedError");
					}
				};
			},
		],
		[
			"audio refused",
			() => {
				AudioContext.prototype.resume = () =>
					Promise.reject(new DOMException("refused", "NotAllowedError"));
			},
		],
	];
	for (const [what, breakAudio] of breakages) {
		const context = await browser.newContext({
			viewport: PHONE,
			reducedMotion: "reduce",
			// Blocking the worker would write to the console, which has to stay clean here.
			serviceWorkers: "allow",
		});
		await context.addInitScript(breakAudio);
		const page = await context.newPage();
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		page.on("console", (message) => {
			if (["error", "warning"].includes(message.type()))
				errors.push(message.text());
		});
		await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
		await page.getByLabel("Tablero").waitFor();
		await tapSound(page);
		await tapSound(page);
		await solveAll(page, puzzle);
		await page
			.getByRole("dialog")
			.getByRole("heading", { name: "¡Perfecto!" })
			.waitFor();
		await sleep(200);
		expect(
			errors.length === 0,
			`a win with ${what} should leave the console clean, got ${errors.join(" / ")}`,
		);
		await context.close();
	}
	console.log(
		`✔ the game plays on without audio (${breakages.map(([what]) => what).join(", ")})`,
	);
}

/** At 320 px the end screen's switch is easy to tap, on the screen and clear of the longest title. */
async function soundSwitchLayoutJourney(browser: Browser) {
	const context = await browser.newContext({
		viewport: { width: 320, height: 640 },
		deviceScaleFactor: 2,
		// The dialog grows as it opens, and with it the switch.
		reducedMotion: "reduce",
	});
	const page = await context.newPage();
	await page.addInitScript(
		([key, value]) => localStorage.setItem(key, value),
		savedGame(puzzle, "lost")[0] as [string, string],
	);
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	const dialog = page.getByRole("dialog");
	await dialog.waitFor();
	const own = await boxOf(soundSwitch(dialog));
	expect(
		own.width >= 44 && own.height >= 44,
		`the switch should be at least 44px, got ${own.width}x${own.height}`,
	);
	// The text itself, not its box, which spans the whole dialog.
	const title = await dialog
		.getByRole("heading", { level: 2 })
		.evaluate((el) => {
			const range = document.createRange();
			range.selectNodeContents(el);
			return range.getBoundingClientRect().right;
		});
	expect(
		own.x >= title && own.x + own.width <= 320,
		`the switch should sit right of the title and on the screen, got ${title} | ${own.x}-${own.x + own.width}`,
	);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
		"the switch should not make the page scroll sideways",
	);
	console.log("✔ the sound switch fits the end screen at 320px");
	await context.close();
}

/** Renders the sound the build ships, with its own code, into samples: it must not clip, startle or drag on. Also saves it as a WAV. */
async function winSoundRender(browser: Browser) {
	const RATE = 48_000;
	const context = await browser.newContext({ viewport: PHONE });
	await context.addInitScript((rate) => {
		// The page schedules into an offline context instead of the speakers.
		const offline = new OfflineAudioContext(1, rate * 3, rate);
		offline.resume = () => Promise.resolve();
		Object.assign(offline, { close: () => Promise.resolve() });
		Object.assign(window, {
			offline,
			AudioContext: function OfflineStandIn() {
				return offline;
			},
		});
	}, RATE);
	const page = await context.newPage();
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await page.getByLabel("Tablero").waitFor();
	await openMenu(page);
	const encoded = await page.evaluate(async () => {
		const { offline } = window as unknown as { offline: OfflineAudioContext };
		// Every source must be scheduled before rendering starts.
		const scheduled = new Promise<void>((resolve) => {
			const start = OscillatorNode.prototype.start;
			OscillatorNode.prototype.start = function (when) {
				start.call(this, when);
				setTimeout(resolve, 50);
			};
		});
		const button = document.querySelector<HTMLElement>(
			'[role="menuitemcheckbox"]',
		);
		while (button?.getAttribute("aria-checked") !== "false") {
			button?.click();
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
		button.click();
		await scheduled;
		const samples = (await offline.startRendering()).getChannelData(0);
		let binary = "";
		for (const byte of new Uint8Array(samples.buffer))
			binary += String.fromCharCode(byte);
		return btoa(binary);
	});
	await context.close();
	const bytes = new Uint8Array(Buffer.from(encoded, "base64"));
	const samples = new Float32Array(bytes.buffer);

	const peakIn = (from: number, to: number) =>
		samples
			.subarray(Math.round(from * RATE), Math.round(to * RATE))
			.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0);
	const seconds = samples.findLastIndex((v) => Math.abs(v) > 0.001) / RATE;
	const loudness = momentaryLoudness(samples);
	const pop = peakIn(0, 0.15);
	const jingle = peakIn(0.2, 3);
	const summary = `${seconds.toFixed(2)} s, peak ${decibels(Math.max(pop, jingle))} dBFS (pop ${decibels(pop)}, jingle ${decibels(jingle)}), loudest 400 ms ${loudness.toFixed(1)} LUFS`;
	expect(Math.max(pop, jingle) < 0.7, `the sound should not clip: ${summary}`);
	expect(
		pop > 0.2 && jingle > 0.2,
		`pop and jingle should both be heard: ${summary}`,
	);
	expect(
		pop < jingle * 2,
		`the pop should not tower over the jingle: ${summary}`,
	);
	expect(
		seconds > 1.2 && seconds < 2,
		`the sound should last a second and a half or so: ${summary}`,
	);
	expect(
		loudness > -24 && loudness < -16,
		`the sound should be moderate: ${summary}`,
	);
	expect(
		peakIn(0, 0.005) < 0.001 && peakIn(2.5, 3) < 0.0001,
		"the sound should start from silence and fade back into it",
	);
	const path = join(EVIDENCE_DIR, "win-sound.wav");
	await writeFile(path, wav(samples, RATE));
	console.log(`✔ win sound rendered: ${summary} (${path})`);
}

function decibels(level: number): string {
	return (20 * Math.log10(level)).toFixed(1);
}

/** Loudest 400 ms in LUFS, K-weighted as in ITU-R BS.1770 with its 48 kHz coefficients. */
function momentaryLoudness(samples: Float32Array): number {
	const filter = (
		input: Float64Array,
		[b0, b1, b2]: readonly [number, number, number],
		[a1, a2]: readonly [number, number],
	) => {
		let [x1, x2, y1, y2] = [0, 0, 0, 0];
		return input.map((x) => {
			const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
			[x2, x1, y2, y1] = [x1, x, y1, y];
			return y;
		});
	};
	const shelved = filter(
		Float64Array.from(samples),
		[1.53512485958697, -2.69169618940638, 1.19839281085285],
		[-1.69065929318241, 0.73248077421585],
	);
	const weighted = filter(
		shelved,
		[1, -2, 1],
		[-1.99004745483398, 0.99007225036621],
	);
	const size = 19_200;
	let loudest = 0;
	for (let from = 0; from + size <= weighted.length; from += 480) {
		const power = weighted
			.subarray(from, from + size)
			.reduce((sum, v) => sum + v * v, 0);
		loudest = Math.max(loudest, power / size);
	}
	return -0.691 + 10 * Math.log10(loudest);
}

/** 16-bit mono WAV. */
function wav(samples: Float32Array, rate: number): Buffer {
	const data = Buffer.alloc(samples.length * 2);
	samples.forEach((v, i) => {
		data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32_767), i * 2);
	});
	const header = Buffer.alloc(44);
	header.write("RIFF", 0);
	header.writeUInt32LE(36 + data.length, 4);
	header.write("WAVEfmt ", 8);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(rate, 24);
	header.writeUInt32LE(rate * 2, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36);
	header.writeUInt32LE(data.length, 40);
	return Buffer.concat([header, data]);
}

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

/**
 * A build of the site for real, in `dist/<name>`, from a copy of the repo that
 * `change` has changed. Returns its folder.
 */
async function buildSite(
	name: string,
	change: (copy: string) => Promise<void>,
): Promise<string> {
	const repo = join(import.meta.dirname, "..");
	// Inside the repo, so that it finds node_modules.
	const copy = join(repo, "dist", name);
	await rm(copy, { recursive: true, force: true });
	for (const path of APP_PATHS)
		await cp(join(repo, path), join(copy, path), { recursive: true });
	await change(copy);
	const { scripts } = JSON.parse(
		await readFile(join(copy, "package.json"), "utf8"),
	);
	const bin = join(repo, "node_modules", ".bin");
	const result = spawnSync(scripts.build, {
		cwd: copy,
		shell: true,
		encoding: "utf8",
		// Nothing else can stop it: this waits without letting a timer run.
		timeout: JOURNEY_LIMIT_MS / 2,
		env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` },
	});
	expect(
		result.status === 0,
		`the ${name} site should build: ${result.error ?? result.stderr}`,
	);
	return join(copy, "dist", "client");
}

function writePuzzle(copy: string, added: PuzzleFile): Promise<void> {
	return writeFile(
		join(copy, "puzzles", filenameForId(added.id)),
		JSON.stringify(added),
	);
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

/** A phone with the service worker allowed, on a site of its own, on the first day that only the next deploy has a puzzle for. */
async function phoneOn(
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
function untilOffline(page: Page): Promise<void> {
	return until(
		page,
		() => navigator.serviceWorker.controller !== null,
		"the service worker to be ready",
	);
}

/** Counts the times a page loads from now on. */
function countLoads(page: Page): { count: number } {
	const loads = { count: 0 };
	page.on("domcontentloaded", () => {
		loads.count += 1;
	});
	return loads;
}

async function untilLoads(loads: { count: number }, expected: number) {
	for (let i = 0; i < 100 && loads.count < expected; i++) await sleep(50);
	expect(
		loads.count === expected,
		`the page should have loaded ${expected} time(s), got ${loads.count}`,
	);
}

/** Everything the game keeps on the device. */
function saves(page: Page): Promise<Record<string, string>> {
	return page.evaluate(() => ({ ...localStorage }));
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

/** The puzzle files that a page has asked for, in order and as often as it did: `puzzles-2026-12`. */
function askedMonths(pages: PagesServer): string[] {
	return pages.log.flatMap(
		({ file }) => file.match(/\/((?:puzzles|kids)-\d{4}-\d{2})-/)?.[1] ?? [],
	);
}

function monthFileOf(p: Puzzle): string {
	return `${isKids(p) ? "kids" : "puzzles"}-${monthOf(p.date)}`;
}

/** The last day of a month that has puzzles, and so has the day after it; for both sections. */
function monthEnd(): number | undefined {
	const date = dates.find((d) => {
		const next = dateOf(dayOf(d) + 1);
		return (
			monthOf(next) !== monthOf(d) &&
			dates.includes(next) &&
			[d, next].every((date) => kidsPuzzles.some((p) => p.date === date))
		);
	});
	return date ? dayOf(date) : undefined;
}

/** A phone without offline play, on a server of its own, at some time of some day. */
async function visitorOn(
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

/** The same site with other names for the scripts and for a month, as an earlier deploy had them. */
async function earlierSite(month: string): Promise<string> {
	const site = join(ROOT, "..", `earlier-${PORT}`);
	await rm(site, { recursive: true, force: true });
	await cp(ROOT, site, { recursive: true });
	const assets = await readdir(join(site, HASHED_FOLDER));
	const renamed = assets
		.filter((name) => name.startsWith("index-") || name.startsWith(month))
		.map((name): [string, string] => [
			name,
			name.replace(/-[\w-]{8}\.(\w+)$/, "-earlier0.$1"),
		]);
	expect(renamed.length === 2, `two files to rename, got ${renamed}`);
	for (const [from, to] of renamed)
		await rename(
			join(site, HASHED_FOLDER, from),
			join(site, HASHED_FOLDER, to),
		);
	for (const name of await readdir(site, { recursive: true })) {
		if (!/\.(html|js|json)$/.test(name)) continue;
		const text = await readFile(join(site, name), "utf8");
		const other = renamed.reduce(
			(t, [from, to]) => t.replaceAll(from, to),
			text,
		);
		if (other !== text) await writeFile(join(site, name), other);
	}
	return site;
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

interface KidsSite {
	pages: PagesServer;
	words: Puzzle;
	pictures: Puzzle;
	/** The one of KIDS_TODAY. */
	themed: Puzzle;
	locked: Puzzle;
	all: Puzzle[];
	/** Two ordinary ones, open long after every other puzzle. */
	ordinary: { words: Puzzle; pictures: Puzzle };
}

/** The site with four invented kids puzzles in the place of the real ones: words, pictograms, a day without any, a themed one, and one more day. And two ordinary ones, to show what no real puzzle may. */
function openKidsSite(): Promise<KidsSite> {
	const build = async (): Promise<KidsSite> => {
		const first = Math.max(...everyPlayable.map(({ id }) => id)) + 1;
		const kids = { audience: "kids", difficulty: "easy" };
		const all = [
			{ ...testPuzzle, ...kids, date: "2026-12-03" },
			{ ...pictogramPuzzle, ...kids, date: "2026-12-04" },
			{ ...testPuzzle, ...kids, date: KIDS_TODAY, theme: "navidad" },
			{ ...pictogramPuzzle, ...kids, date: "2026-12-07" },
		].map((p, i) => puzzleSchema.parse({ ...p, id: first + i }));
		const ordinary = {
			words: puzzleSchema.parse({
				...testPuzzle,
				id: first + all.length,
				date: dateOf(ORDINARY_DAY - 1),
			}),
			pictures: puzzleSchema.parse({
				...pictogramPuzzle,
				id: first + all.length + 1,
				date: dateOf(ORDINARY_DAY),
			}),
		};
		// Two parts use it, and they can run side by side on different ports.
		const site = await buildSite(`kids-${PORT}`, async (copy) => {
			for (const { id } of everyPlayable.filter(isKids))
				await rm(join(copy, "puzzles", filenameForId(id)));
			for (const p of [...all, ordinary.words, ordinary.pictures])
				await writePuzzle(copy, p);
		});
		const [words, pictures, themed, locked] = all as [
			PuzzleFile,
			PuzzleFile,
			PuzzleFile,
			PuzzleFile,
		];
		const pages = await servePages(site, 0);
		return { pages, words, pictures, themed, locked, all, ordinary };
	};
	kidsSite ??= build();
	return kidsSite;
}

/** A page of the kids site at noon of a day, with these entries saved before it opens. */
async function kidsPage(
	browser: Browser,
	day: number,
	{ width = PHONE.width, dark = false, saved = [] as [string, string][] } = {},
): Promise<{ page: Page; open: (path: string) => Promise<void> }> {
	const { pages } = await openKidsSite();
	const context = await browser.newContext({
		viewport: { width, height: PHONE.height },
		deviceScaleFactor: 2,
		reducedMotion: "reduce",
		colorScheme: dark ? "dark" : "light",
		permissions: ["clipboard-read", "clipboard-write"],
	});
	await context.addInitScript((entries) => {
		for (const [key, value] of entries)
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
	}, saved);
	const page = watched(await context.newPage());
	await page.clock.setFixedTime(noonOf(day));
	return {
		page,
		open: async (path) => {
			await page.goto(`${pages.origin}${BASE}${path}`);
		},
	};
}

function kidsIcon(page: Page): Locator {
	return page
		.getByRole("banner")
		.getByRole("link", { name: "Niños", exact: true });
}

function kidsHeading(page: Page, p: Puzzle, today = false): Locator {
	return page.getByRole("heading", {
		name: `Rompecabezas ${today ? "de hoy" : `del ${dayName(p.date)}`}`,
		exact: true,
	});
}

/** In the kids section every link but the title stays in it, the icon is marked, and no difficulty shows. */
async function expectInKids(page: Page, where: string) {
	await page
		.getByRole("navigation", { name: "Principal" })
		.getByRole("link", { name: "Días" })
		.waitFor();
	const links = await page
		.locator("a[href]")
		.evaluateAll((all) =>
			all.map((a) => `${a.textContent}: ${a.getAttribute("href")}`),
		);
	const out = links.filter((link) => !/: \/conexiones\/ninos(\/|$)/.test(link));
	expect(
		out.join() === `Conexiones: ${BASE}/`,
		`only the title should lead out of the kids section ${where}, got ${out.join(", ")}`,
	);
	expect(
		(await kidsIcon(page).getAttribute("aria-current")) === "page",
		`the icon should be marked ${where}`,
	);
	expect(
		(await page
			.getByRole("img", { name: /^(Dificultad: |Pictogramas$)/ })
			.count()) === 0,
		`no difficulty should show ${where}`,
	);
}

/** Outside the kids section nothing but the icon leads to it. */
async function expectOutsideKids(page: Page, where: string) {
	await page
		.getByRole("navigation", { name: "Principal" })
		.getByRole("link", { name: "Archivo" })
		.waitFor();
	expect(
		(await page.locator('a[href*="/ninos"]').count()) === 1 &&
			(await kidsIcon(page).getAttribute("aria-current")) === null,
		`only the icon should lead to the kids section ${where}`,
	);
}

/** A child plays on a phone that has the stats of somebody else: a win and a loss, from the icon to the shared result, change none of them. */
async function kidsPlayJourney(browser: Browser) {
	const { words, pictures, themed, all } = await openKidsSite();
	const today = dayOf(KIDS_TODAY);
	const stats = JSON.stringify({
		v: 1,
		played: 7,
		won: 6,
		currentStreak: 3,
		maxStreak: 5,
		lastWonDay: today - 1,
	});
	const { page, open } = await kidsPage(browser, today, {
		saved: [["conexiones:stats", stats]],
	});
	const statsNow = () =>
		page.evaluate(() => localStorage.getItem("conexiones:stats"));
	const dialog = page.getByRole("dialog");
	const daysLink = page
		.getByRole("navigation", { name: "Principal" })
		.getByRole("link", { name: "Días" });

	await open("/");
	await dailyHeading(page, todayId(today)).waitFor();
	await expectOutsideKids(page, "on the home page");
	const title = await boxOf(
		page.getByRole("banner").getByRole("link", { name: "Conexiones" }),
	);
	const icon = await boxOf(kidsIcon(page));
	const gap = icon.x - (title.x + title.width);
	expect(
		gap >= 0 &&
			gap < 16 &&
			Math.min(icon.width, icon.height) >= 40 &&
			Math.abs(icon.y + icon.height / 2 - title.y - title.height / 2) < 3,
		`the icon should be right next to the title and easy to tap, got a gap of ${gap} and ${icon.width}x${icon.height}`,
	);

	await kidsIcon(page).click();
	await kidsHeading(page, themed, true).waitFor();
	await expectInKids(page, "on today's puzzle");
	await expectTheme(page, themed, true);
	expect(
		(await daySwitch(page).count()) === 0,
		"a kids puzzle should offer no other of its day",
	);
	await takeTip(page);
	await expectTips(page, 2, [clueText(themed.groups[0])]);
	await solveAll(page, themed);
	await dialog
		.getByText(`Conexiones para niños · ${dayName(themed.date)}`)
		.waitFor();
	await expectInKids(page, "on the end screen");
	const text = await dialog.innerText();
	expect(
		!/Racha|Jugados|Siguiente|#\d/.test(text),
		"a kids end screen should have no stats, number or next puzzle",
	);
	await dialog.getByRole("button", { name: "Compartir" }).click();
	await page.getByText("Resultado copiado").waitFor();
	const shared = await page.evaluate(() => navigator.clipboard.readText());
	expect(
		shared ===
			[
				`Conexiones para niños · ${dayName(themed.date)}`,
				"Pistas usadas: 1",
				"🟨🟨🟨🟨",
				"🟩🟩🟩🟩",
				"🟦🟦🟦🟦",
				"🟪🟪🟪🟪",
				"https://ernestor.github.io/conexiones/ninos",
			].join("\n"),
		`the shared text should say it is a kids puzzle, got:\n${shared}`,
	);

	await dialog.getByRole("link", { name: "Otros días" }).click();
	const states = async (expected: Map<Puzzle, string>) => {
		await page.getByRole("grid").waitFor();
		for (const [p, state] of expected)
			await page
				.locator(`[data-date="${p.date}"][aria-label*="${state}"]`)
				.waitFor();
	};
	await states(
		new Map([
			[words, "Sin jugar"],
			[pictures, "Sin jugar"],
			[themed, "Resuelto"],
			[all[3] as Puzzle, "Cerrado"],
		]),
	);
	await expectInKids(page, "on the calendar");

	// A day that was missed, lost this time.
	await calendarDay(page, pictures.date).getByRole("link").click();
	await kidsHeading(page, pictures).waitFor();
	await page.getByText("Forma cuatro grupos de cuatro dibujos.").waitFor();
	await expectInKids(page, "on another day's puzzle");
	const labels = pictogramLabels(pictures) ?? {};
	const guesses = pictures.groups.map((group, i) => [
		...group.words.slice(0, 3),
		(pictures.groups[(i + 1) % 4] as Group).words[0],
	]);
	const board = page.getByLabel("Tablero");
	for (const guess of guesses) {
		for (const glyph of guess)
			await board
				.getByRole("button", { name: labels[glyph] as string, exact: true })
				.click();
		await page.getByRole("button", { name: "Enviar" }).click();
		if (guess !== guesses.at(-1))
			await page.getByRole("button", { name: "Deseleccionar todo" }).click();
	}
	await endButton(page).click();
	await dialog.getByText("La próxima vez será").waitFor();
	expect(
		(await dialog.getByText(/Racha|Jugados/).count()) === 0,
		"a lost kids puzzle should show no stats",
	);
	await dialog.getByRole("link", { name: "Otros días" }).click();
	await states(new Map([[pictures, "No salió"]]));
	await page.reload();
	await states(
		new Map([
			[pictures, "No salió"],
			[themed, "Resuelto"],
		]),
	);
	expect(
		(await statsNow()) === stats,
		"kids puzzles should leave the stats and the streak as they were",
	);

	// The number of a kids puzzle opens it in its section, and the other way round nothing does.
	await open(`/rompecabezas/${words.id}`);
	await kidsHeading(page, words).waitFor();
	expect(
		new URL(page.url()).pathname === `${BASE}/ninos/${words.id}`,
		`an ordinary link to a kids puzzle should move to its section, got ${page.url()}`,
	);
	await expectInKids(page, "after an ordinary link");
	for (const path of [`/ninos/${puzzle.id}`, "/ninos/nada"]) {
		await open(path);
		await page.getByText("Ese rompecabezas no existe").waitFor();
		await expectInKids(page, `at ${path}`);
	}

	await daysLink.click();
	await page
		.getByRole("banner")
		.getByRole("link", { name: "Conexiones" })
		.click();
	await dailyHeading(page, todayId(today)).waitFor();
	await expectOutsideKids(page, "after the title");
	// The other way round: an ordinary win still counts, and only that one.
	const ordinary = puzzlesFor(today)[0] as Puzzle;
	await solveAll(page, ordinary);
	await dialog.getByText("Mejor racha").waitFor();
	await expectOutsideKids(page, "on an ordinary end screen");
	const after = JSON.parse((await statsNow()) as string);
	expect(
		after.played === 8 && after.won === 7 && after.currentStreak === 4,
		`an ordinary win should count as always, got ${JSON.stringify(after)}`,
	);
	console.log(
		"✔ kids puzzles are won, lost and shared in their section, and leave the stats and the streak alone",
	);
	await page.context().close();
}

/** What the kids section says on every kind of day, and that the ordinary pages say what they always did. */
async function kidsEveryDayJourney(browser: Browser) {
	const { words, pictures, themed, locked, all } = await openKidsSite();
	const at = (p: Puzzle) => dayOf(p.date);
	const days: [day: number, shown: Puzzle | null, note: RegExp][] = [
		[at(words) - 1, null, /^Se abre el jueves 3 de diciembre\.$/],
		[at(words), words, /^jueves 3 de diciembre$/i],
		[at(pictures), pictures, /^viernes 4 de diciembre$/i],
		[at(pictures) + 1, pictures, /^Hoy no hay uno nuevo\. ¡Juega este!$/],
		[at(themed), themed, /^domingo 6 de diciembre$/i],
		[at(locked) + 1, locked, /^¡Ya se abrieron todos! Por ahora no hay/],
		[lastDay + 400, locked, /^¡Ya se abrieron todos! Por ahora no hay/],
	];
	await Promise.all(
		days.map(async ([day, shown, note]) => {
			const when = `on ${dateOf(day)}`;
			const { page, open } = await kidsPage(browser, day);
			await open("/ninos");
			await page.getByText(note).waitFor();
			if (shown) {
				await kidsHeading(page, shown, at(shown) === day).waitFor();
				await untilCount(
					page.getByLabel("Tablero").getByRole("button"),
					16,
					`the kids board ${when}`,
				);
			} else
				expect(
					(await page.getByLabel("Tablero").count()) === 0,
					`no kids puzzle should be open ${when}`,
				);
			await expectInKids(page, when);

			await open("/ninos/dias");
			await page.getByRole("grid").waitFor();
			const linked = await page
				.locator("main table a")
				.evaluateAll((links) => links.length);
			// All four are in December, so there is no other month to go to.
			for (const step of ["Mes anterior", "Mes siguiente"])
				expect(
					await page.getByRole("button", { name: step }).isDisabled(),
					`${step} should lead to no month without kids puzzles ${when}`,
				);
			await open("/ninos/dias?mes=2027-01");
			await page.getByRole("grid", { name: "diciembre de 2026" }).waitFor();
			expect(
				linked === all.filter((p) => isOpen(p, day)).length,
				`the kids calendar should lead to every open puzzle and to no other ${when}, got ${linked}`,
			);

			await open("/");
			const [start] = puzzlesFor(day);
			await (start
				? dailyHeading(page, start.id)
				: lockedNotice(page)
			).waitFor();
			await expectOutsideKids(page, `on the home page ${when}`);
			await open("/archivo");
			await page.getByRole("grid").waitFor();
			await expectArchiveDays(
				page,
				playable.filter((p) => isOpen(p, day)),
				day,
				`with kids puzzles ${when}`,
			);
			await expectOutsideKids(page, `in the archive ${when}`);
			await page.context().close();
		}),
	);
	// With every ordinary puzzle played, `Aleatorio` picks among all it has: never a kids one, which is still unplayed.
	const { page, open } = await kidsPage(browser, dayOf(themed.date), {
		saved: playable.flatMap((p) => savedGame(p, "won")),
	});
	await open("/archivo");
	await page.getByRole("button", { name: "Aleatorio" }).click();
	await page.waitForURL(/\/rompecabezas\/\d+$/);
	expect(
		playable.some(({ id }) => page.url().endsWith(`/${id}`)),
		"Aleatorio should pick an ordinary puzzle",
	);
	await page.context().close();
	console.log(
		`✔ ${days.length} kinds of day have one kids puzzle or the latest one, and none on the ordinary pages`,
	);
}

/** Before its day a kids puzzle opens from nowhere and no built page holds its words; at midnight it opens by itself. */
async function kidsLockedJourney(browser: Browser) {
	const { pages, themed, locked, all } = await openKidsSite();
	const today = dayOf(KIDS_TODAY);
	const { page, open } = await kidsPage(browser, today);
	for (const path of ["ninos", "rompecabezas"])
		for (const query of ["", "?spa"]) {
			await open(`/${path}/${locked.id}${query}`);
			await page.getByText("Se abre el lunes 7 de diciembre.").waitFor();
			await kidsHeading(page, locked).waitFor();
			await expectInKids(page, "on a locked puzzle");
			expect(
				(await page.getByLabel("Tablero").count()) === 0,
				"a kids puzzle should show no board before its day",
			);
		}
	const shapes = new Set<string>();
	for (const path of ["/ninos/", "/ninos/dias/", ...all.map(pathOf)]) {
		const response = await page.request.get(`${pages.origin}${BASE}${path}`);
		expect(response.ok(), `${path} should have a page of its own`);
		const html = await response.text();
		for (const p of all)
			for (const text of [
				...p.words,
				...p.groups.flatMap(({ category, clue }) => [category, clue]),
			])
				expect(!html.includes(text), `${path} should hold no puzzle's text`);
		if (/\d/.test(path)) shapes.add(shapeOf(html));
	}
	expect(
		shapes.size === 2,
		`the built kids pages should differ in nothing but the number, the month and the font, got ${shapes.size} kinds`,
	);
	await page.context().close();

	const before = async (path: string) => {
		const { page, open } = await kidsPage(browser, today);
		await page.clock.install({ time: midnightOf(today + 1).getTime() - 4000 });
		await open(path);
		return page;
	};
	const [own, home, days] = (await Promise.all(
		[pathOf(locked), "/ninos", "/ninos/dias"].map(before),
	)) as [Page, Page, Page];
	await Promise.all([
		own.getByLabel("Tablero").waitFor(),
		(async () => {
			await kidsHeading(home, themed, true).waitFor();
			await home.getByLabel("Tablero").getByRole("button").first().click();
			await home
				.getByText(`¡Ya se abrió el del ${dayName(locked.date)}!`)
				.waitFor();
			expect(
				(await pressed(home.getByLabel("Tablero")).count()) === 1,
				"midnight should not take the board away from a child",
			);
			await home.getByRole("button", { name: "Jugar" }).click();
			await home.getByText(/^lunes 7 de diciembre$/i).waitFor();
		})(),
		(async () => {
			const day = calendarDay(days, locked.date);
			await day.waitFor();
			expect(
				(await day.getByRole("link").count()) === 0,
				"a kids day should not open before midnight",
			);
			await days.setViewportSize({ width: 390, height: 240 });
			await day.focus();
			const place = await days.evaluate(() => {
				scrollTo(0, document.body.scrollHeight);
				return scrollY;
			});
			await day.getByRole("link").waitFor();
			await untilFocusOn(
				day.getByRole("link"),
				"on the day that had it when it opened",
			);
			const now = await days.evaluate(() => scrollY);
			expect(
				place > 200 && now === place,
				`midnight should not scroll the page, which was at ${place} and is at ${now}`,
			);
		})(),
	]);
	for (const page of [own, home, days]) await page.context().close();
	console.log(
		"✔ a kids puzzle is locked until midnight, and no built page gives it away",
	);
}

/** Everything wrong with how the top bar fits the screen: a link or the menu's button missing, cut off, hard to tap, on top of another or, when it has to be `oneLine`, not on the same line. */
function barProblems(oneLine: boolean): string[] {
	const found: string[] = [];
	// The archive opens scrolled to today.
	scrollTo(0, 0);
	if (document.documentElement.scrollWidth > innerWidth)
		found.push("the page scrolls sideways");
	// Without the button that skips it, which only the keyboard sees.
	const bar = [
		...document.querySelectorAll("header :is(a, button):not([data-skip])"),
	].map((element) => {
		const box = element.getBoundingClientRect();
		const name = element.getAttribute("aria-label") ?? element.textContent;
		return { element, name, box, middle: box.y + box.height / 2 };
	});
	const names = bar.map(({ name }) => name).join(", ");
	if (!/^Conexiones, Niños, Hoy, (Archivo|Días), Menú$/.test(names))
		found.push(`the bar has ${names}`);
	bar.forEach(({ element, name, box, middle }, i) => {
		if (box.left < 0 || box.right > innerWidth)
			found.push(`${name} leaves the screen`);
		if (oneLine && Math.abs(middle - (bar[0]?.middle ?? 0)) > 3)
			found.push(`${name} is on another line`);
		for (const other of bar.slice(i + 1))
			if (
				box.left < other.box.right - 0.1 &&
				other.box.left < box.right - 0.1 &&
				box.top < other.box.bottom &&
				other.box.top < box.bottom
			)
				found.push(`${name} and ${other.name} overlap`);
		// The title is as tall as its text, and the end screen covers the bar.
		if (name === "Conexiones" || document.querySelector("dialog:modal")) return;
		// 40px each way, up to the last pixel. A link takes taps a little above and below its box.
		const taps = [middle - 19, middle + 19].every(
			(y) =>
				document
					.elementFromPoint(box.x + box.width / 2, y)
					?.closest("a, button") === element,
		);
		if (box.width < 40 || !taps) found.push(`${name} is hard to tap`);
	});
	return found;
}

/** The bar and the kids pages fit the narrowest phones, in light and dark. */
async function kidsLayoutJourney(browser: Browser) {
	const { words, pictures, themed } = await openKidsSite();
	const today = dayOf(KIDS_TODAY);
	const shots: string[] = [];
	for (const width of [320, PHONE.width])
		for (const dark of [false, true]) {
			const { page, open } = await kidsPage(browser, today, {
				width,
				dark,
				saved: [...savedGame(words, "won"), ...savedGame(pictures, "lost")],
			});
			for (const [name, path] of [
				["normal", "/"],
				["today", "/ninos"],
				["pictures", "/ninos/dias"],
				["end", pathOf(words)],
				["days", "/ninos/dias"],
			] as const) {
				await open(path);
				await (path === "/ninos/dias"
					? page.getByRole("grid")
					: page.getByLabel("Tablero")
				).waitFor();
				if (name === "pictures") {
					await calendarDay(page, pictures.date).getByRole("link").click();
					await page.getByRole("dialog").waitFor();
					await page.getByRole("button", { name: "Ver tablero" }).click();
				}
				if (name === "end") await page.getByRole("dialog").waitFor();
				await page.evaluate(() => document.fonts.ready);
				const problems = await page.evaluate(barProblems, true);
				if (name === "days")
					problems.push(...(await page.evaluate(calendarLayoutProblems)));
				expect(
					problems.length === 0,
					`the ${name} page should fit ${width}px, got ${problems.join("; ")}`,
				);
				// The ordinary board has real words on it.
				if (name === "normal") continue;
				const shot = `kids-${name}-${width}${dark ? "-dark" : ""}.png`;
				await page.screenshot({ path: join(EVIDENCE_DIR, shot) });
				shots.push(shot);
			}
			await calendarDay(page, themed.date)
				.locator(`[data-theme="${themed.theme}"]`)
				.waitFor();
			await page.context().close();
		}
	// Where the bar has no room for one line: a very narrow screen, and larger text.
	const tight: [width: number, text: number][] = [
		[280, 100],
		[300, 100],
		[320, 110],
		[360, 125],
	];
	await Promise.all(
		tight.map(async ([width, text]) => {
			const { page, open } = await kidsPage(browser, today, { width });
			for (const path of ["/", "/archivo", "/ninos", "/ninos/dias"]) {
				await open(path);
				await page
					.getByLabel("Tablero")
					.or(page.getByRole("grid"))
					.first()
					.waitFor();
				await page.addStyleTag({ content: `html{font-size:${text}%}` });
				const problems = await page.evaluate(barProblems, false);
				expect(
					problems.length === 0,
					`${path} should fit ${width}px with text at ${text}%, got ${problems.join("; ")}`,
				);
			}
			await page.context().close();
		}),
	);
	console.log(
		`✔ the kids section fits 320 and ${PHONE.width}px in light and dark (${shots.length} screenshots, ${EVIDENCE_DIR}/kids-*.png)`,
	);
}

/**
 * On a pictogram puzzle nothing that a player reads or hears calls the tiles
 * words, and on a text puzzle nothing calls them pictures, in both sections:
 * the line above the board, the help, the tips and the end screen.
 */
async function instructionsJourney(browser: Browser) {
	const { words, pictures, ordinary } = await openKidsSite();
	const WORDS = /palabra/i;
	const PICTURES = /imagen|imágenes|pictograma|dibujo/i;
	const shots: string[] = [];
	const visit = async (p: Puzzle, entries: string, inHelp: string) => {
		const { page, open } = await kidsPage(browser, ORDINARY_DAY);
		const wrong = p.tiles === "pictogram" ? WORDS : PICTURES;
		const expectRight = async (where: string) => {
			const body = page.locator("body");
			// What is seen, and what a screen reader says: names, states and hidden text.
			const said = `${await body.innerText()}\n${await body.ariaSnapshot()}`;

			const found = said.split("\n").find((line) => wrong.test(line));
			expect(
				!found,
				`${where} of a ${p.tiles} puzzle in ${pathOf(p)} should not say "${found}"`,
			);
		};
		await open(pathOf(p));
		await page.getByText(`Forma cuatro grupos de cuatro ${entries}.`).waitFor();
		await openRules(page);
		const help = tutorial(page);
		await help.getByText(`cuatro ${inHelp}`).first().waitFor();
		await expectRight("the help");
		for (const width of [320, PHONE.width]) {
			await page.setViewportSize({ width, height: PHONE.height });
			expect(
				await help.evaluate((el) => el.scrollWidth <= el.clientWidth),
				`the help should fit ${width}px`,
			);
			await page.evaluate(() => document.fonts.ready);
			const kind = `${isKids(p) ? "kids" : "ordinary"}-${p.tiles}`;
			const shot = `help-${kind}-${width}.png`;
			await page.screenshot({ path: join(EVIDENCE_DIR, shot) });
			shots.push(shot);
		}
		await help.getByRole("button", { name: "Cerrar" }).click();
		for (const left of [2, 1, 0]) {
			await tipButton(page).click();
			await untilCount(tipItems(page), 3 - left, "the tips in sight");
			await sleep(GUARD_OVER_MS);
		}
		await tipItems(page)
			.getByText(new RegExp(`${entries} marcad[ao]s van junt[ao]s`))
			.waitFor();
		await expectRight("the tips");
		await solveAll(page, p);
		await page.getByRole("dialog").waitFor();
		await expectRight("the end screen");
		await page.context().close();
	};
	await Promise.all([
		visit(ordinary.words, "palabras", "palabras"),
		visit(ordinary.pictures, "pictogramas", "imágenes"),
		visit(words, "palabras", "palabras"),
		visit(pictures, "dibujos", "dibujos"),
	]);
	console.log(
		`✔ the instructions talk about words or pictures, as the board does, in both sections (${shots.length} screenshots, ${EVIDENCE_DIR}/help-*.png)`,
	);
}

/** After one visit to the ordinary game, the kids section works without a network. */
async function kidsOfflineJourney(browser: Browser) {
	const { pages: site, words, pictures, themed } = await openKidsSite();
	const { pages, context, open } = await phoneOn(browser, site.site);
	await context.clock.setSystemTime(noonOf(dayOf(KIDS_TODAY)));
	const first = await open("/");
	await untilOffline(first);
	await first.close();
	pages.network = "down";
	const page = await open("/ninos");
	await kidsHeading(page, themed, true).waitFor();
	await expectInKids(page, "offline");
	await page.goto(`${pages.origin}${BASE}${pathOf(pictures)}`);
	await kidsHeading(page, pictures).waitFor();
	await page.evaluate(() => document.fonts.ready);
	expect(
		await page.evaluate(
			(glyphs) => document.fonts.check('32px "Noto Emoji"', glyphs),
			pictures.words.join(""),
		),
		"a kids puzzle should have its drawings offline",
	);
	await solveAll(page, pictures);
	await page.getByRole("dialog").waitFor();
	await page.goto(`${pages.origin}${BASE}/rompecabezas/${words.id}`);
	await kidsHeading(page, words).waitFor();
	await page.goto(`${pages.origin}${BASE}/ninos/dias`);
	await calendarDay(page, pictures.date)
		.getByRole("link", { name: /Resuelto/ })
		.waitFor();
	await expectInKids(page, "on the calendar, offline");
	console.log("✔ the kids section works offline");
	await context.close();
	pages.close();
}

function helpButton(page: Page): Locator {
	return page.getByRole("button", { name: "¿Cómo se juega?", exact: true });
}

/** The tutorial, on its demo or on the written rules. */
function tutorial(page: Page): Locator {
	return page.getByRole("dialog", {
		name: /^(¿Cómo se juega\?|Las reglas)$/,
	});
}

/** One of the tutorial's own buttons; its board has some of the game's. */
function tutorialButton(page: Page, name: string): Locator {
	return tutorial(page).getByRole("button", { name, exact: true });
}

/** Closed, and out of the page too: the browser tells the page of it in the next frame. */
function untilTutorialCloses(page: Page): Promise<void> {
	return untilCount(
		page.locator("dialog:not([aria-labelledby='end-title'])"),
		0,
		"the tutorial",
	);
}

async function openRules(page: Page) {
	await helpButton(page).click();
	await tutorialButton(page, "Reglas").click();
}

/** What the tutorial shows: its scene and, on its board, the tiles in order, the taken ones and the mistakes left. */
function tutorialState(page: Page) {
	return tutorial(page).evaluate((dialog) => {
		const words = (selector: string) =>
			[...dialog.querySelectorAll<HTMLElement>(selector)].map(
				(tile) => tile.dataset.word,
			);
		const said = dialog.querySelector("[aria-live]") as HTMLElement;
		return {
			scene: dialog.querySelector<HTMLElement>("[data-scene]")?.dataset.scene,
			said: said.textContent ?? "",
			tiles: words("[data-word]"),
			taken: words('[data-word][aria-pressed="true"]'),
			left: dialog
				.querySelector('[role="img"][aria-label$="de 4"]')
				?.getAttribute("aria-label"),
			oneAway: [...dialog.querySelectorAll("[data-scene] p")].some(
				(p) => p.textContent === "¡Casi!",
			),
		};
	});
}

/** Everything that the site has saved, but for whether the tutorials were seen. */
function savedNow(page: Page) {
	return page.evaluate(() =>
		JSON.stringify(
			Object.entries(localStorage)
				.filter(([key]) => !key.startsWith("conexiones:tutorial"))
				.sort(),
		),
	);
}

/** Asserts that no tutorial is open, once whatever opens it has had its chance. */
async function expectNoTutorial(page: Page, when: string) {
	await page.getByRole("main").getByRole("heading").first().waitFor();
	await settle(page);
	expect((await tutorial(page).count()) === 0, `no tutorial ${when}`);
}

/**
 * The first visit, left alone: the demo goes through its scenes by itself, stops
 * when it is paused or out of sight, and leaves the puzzle behind it untouched
 * and silent. The unit tests have its exact length.
 */
async function tutorialPlaysJourney() {
	/** Shorter than any moment of the demo, so none goes by unseen; each one ends up to this much later than it would. */
	const STEP_MS = 250;
	const played = await Promise.all(
		TUTORIAL_KINDS.map(async (p) => {
			const context = await newVisitor({ viewport: PHONE });
			await context.addInitScript(recordAudio);
			const page = watched(await context.newPage());
			const start = noonOf(lastDay).getTime();
			await page.clock.install({ time: start });
			await page.goto(`${ORIGIN}${BASE}${pathOf(p)}`);
			await tutorial(page).waitFor();
			await page.clock.pauseAt(start + 60_000);
			// The jump may have gone on to the second moment, or the second scene.
			await tutorialButton(page, "Anterior").click();
			await settle(page);
			const run = async (ms: number) => {
				await page.clock.runFor(ms);
				await settle(page);
				return tutorialState(page);
			};
			const stays = async (when: string) => {
				const before = JSON.stringify(await tutorialState(page));
				const after = JSON.stringify(await run(60_000));
				expect(before === after, `the demo should stop ${when}`);
			};

			const scenes: string[] = [];
			const said = new Set<string>();
			let shuffled = "";
			let stopped = false;
			/** How long the four that look right stay in sight before `Enviar`. */
			let looking = 0;
			let ms = 0;
			for (let now = await tutorialState(page); ; now = await run(STEP_MS)) {
				const { scene = "", tiles, taken, left, oneAway } = now;
				if (scene !== scenes.at(-1)) {
					scenes.push(scene);
					said.add(now.said);
				}
				if (scene === "end") break;
				ms += STEP_MS;
				expect(ms < 115_000, `the demo should be over by now, at ${scene}`);
				expect(
					left === undefined ||
						scene === "oneAway" ||
						left === (scenes.includes("oneAway") ? "3 de 4" : "4 de 4"),
					`only ¡Casi! should cost a mistake: ${left} left in ${scene}`,
				);
				expect(!oneAway || scene === "oneAway", `¡Casi! shows in ${scene}`);
				if (scene === "green" && taken.length === 2 && !stopped) {
					stopped = true;
					await tutorialButton(page, "Pausar").click();
					await stays("when it is paused");
					await tutorialButton(page, "Reproducir").click();
					await setVisibility(page, "hidden");
					await stays("while nobody can see it");
					await setVisibility(page, "visible");
					await settle(page);
				}
				if (scene === "doubt" && taken.length === 4) looking += STEP_MS;
				expect(
					scene !== "clue" || taken.length === 3,
					"the wrong tile should be out before the tips",
				);
				if (scene === "shuffle") {
					shuffled ||= `${tiles}`;
					if (`${tiles}` !== shuffled) shuffled = "yes";
				}
			}
			expect(
				`${scenes}` === `${scenesOf(p)}`,
				`the demo of ${kindOf(p)} should go through ${scenesOf(p)}, got ${scenes}`,
			);
			expect(said.size === scenes.length, "each scene has its own sentence");
			expect(stopped, "the demo should have been paused");
			expect(
				looking >= 3000,
				`the four that look right should stay in sight, got ${looking} ms`,
			);
			expect(shuffled === "yes", "Mezclar should move the tiles");

			await tutorialButton(page, "Ver otra vez").click();
			await settle(page);
			const { scene, tiles } = await tutorialState(page);
			expect(
				scene === "start" && tiles.length === 16,
				"Ver otra vez should start over",
			);
			while ((await tutorialState(page)).scene !== "end")
				await tutorialButton(page, "Siguiente").click();
			await tutorialButton(page, "Empezar a jugar").click();
			await untilTutorialCloses(page);
			await expectSounds(page, 0, "the tutorial");
			expect(
				(await page.locator("[data-confetti]").count()) === 0 &&
					(await page.evaluate(() =>
						localStorage.getItem("conexiones:stats"),
					)) === null,
				"the tutorial should have no confetti and touch no stats",
			);
			const [[key, value]] = JSON.parse(await savedNow(page));
			expect(
				key === `conexiones:puzzle:${p.id}` &&
					JSON.parse(value).guesses.length === 0 &&
					JSON.parse(value).tips.length === 0 &&
					(await pressed(page.getByLabel("Tablero")).count()) === 0,
				"the puzzle behind the tutorial should be as it was",
			);
			await until(
				page,
				() => document.activeElement === document.querySelector("main h1"),
				"the focus to go to the puzzle's heading",
			);
			await context.close();
			return kindOf(p);
		}),
	);
	console.log(
		`✔ the tutorial plays by itself, stops and starts over (${played.join(", ")})`,
	);
}

/** It opens by itself once in each section, for somebody who has not played there, and leads to the puzzle that was open. */
async function tutorialOnceJourney() {
	const kids = everyPlayable.find(isKids);
	const visitor = async (saved: [string, string][] = []) => {
		const context = await newVisitor({ viewport: PHONE });
		const page = watched(await context.newPage());
		await page.addInitScript((entries) => {
			for (const [key, value] of entries)
				if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		}, saved);
		return {
			page,
			open: (path: string) => page.goto(`${ORIGIN}${BASE}${path}`),
		};
	};
	const close = (page: Page) => page.context().close();

	for (const leave of ["Saltar", "Escape", "reload"]) {
		const { page, open } = await visitor();
		await open("/archivo");
		await expectNoTutorial(page, "in the archive");
		await open(pathOf(other));
		await tutorial(page).waitFor();
		if (leave === "Saltar") await tutorialButton(page, leave).click();
		else if (leave === "Escape") await page.keyboard.press("Escape");
		else await page.reload();
		await untilTutorialCloses(page);
		await page
			.getByRole("heading", { name: `Rompecabezas #${other.id}`, exact: true })
			.waitFor();
		expect(
			page.url().replace(/\/$/, "").endsWith(pathOf(other)),
			"a direct link should still lead to its puzzle",
		);
		await untilCount(
			page.getByLabel("Tablero").getByRole("button"),
			16,
			"the board",
		);
		for (const path of [pathOf(other), "/"]) {
			await open(path);
			await expectNoTutorial(page, `in ${path} after ${leave}`);
		}
		if (kids) {
			await open("/ninos");
			await tutorial(page).waitFor();
			await tutorialButton(page, "Saltar").click();
			await page.reload();
			await expectNoTutorial(page, "in the kids section, the second time");
		}
		await close(page);
	}

	const played = await visitor(savedGame(puzzle, "playing"));
	await played.open("/");
	await expectNoTutorial(played.page, "for somebody with a saved game");
	if (kids) {
		await played.open("/ninos");
		await tutorial(played.page).waitFor();
	}
	await close(played.page);

	// Opening a puzzle saves it, but it is not playing.
	const [[key, value]] = savedGame(puzzle, "playing") as [[string, string]];
	const looked = await visitor([
		[key, JSON.stringify({ ...JSON.parse(value), guesses: [] })],
	]);
	await looked.open("/");
	await tutorial(looked.page).waitFor();
	await close(looked.page);
	console.log(
		"✔ the tutorial opens by itself once in each section, and never for who has played",
	);
}

/** `¿Cómo se juega?` in the middle of a game: the board comes back as it was, tiles taken included. With the keyboard, the demo waits. */
async function tutorialMidGameJourney(browser: Browser) {
	// So short that the page scrolls.
	const context = await browser.newContext({
		viewport: { width: PHONE.width, height: 500 },
	});
	const page = watched(await context.newPage());
	const start = noonOf(lastDay).getTime();
	await page.clock.install({ time: start });
	await page.goto(`${ORIGIN}${BASE}${pathOf(puzzle)}`);
	const board = page.getByLabel("Tablero").first();
	const tap = async (words: readonly string[]) => {
		for (const name of words)
			await board.getByRole("button", { name, exact: true }).click();
	};
	await tap([...yellow.words.slice(0, 3), green.words[0]]);
	await page.getByRole("button", { name: "Enviar" }).click();
	await mistakeDots(page, 3).waitFor();
	await page.clock.runFor(2000);
	await tap(yellow.words.slice(0, 1));
	await untilCount(pressed(board), 3, "the selection");
	const game = async () =>
		`${await savedNow(page)} ${await board
			.locator("[data-word]")
			.evaluateAll((tiles) =>
				tiles.map(
					(tile) =>
						`${(tile as HTMLElement).dataset.word} ${tile.getAttribute("aria-pressed")}`,
				),
			)}`;
	const before = await game();
	const expectSame = async (when: string) => {
		await untilTutorialCloses(page);
		expect(
			(await game()) === before,
			`the game should be as it was after ${when}`,
		);
		await until(
			page,
			() => document.activeElement?.textContent === "¿Cómo se juega?",
			`the focus to be back on ¿Cómo se juega? after ${when}`,
		);
	};

	await helpButton(page).click();
	await tutorial(page).waitFor();
	const place = await page.evaluate(() => scrollY);
	expect(place > 0, "the page should be scrolled down to ¿Cómo se juega?");
	await page.mouse.move(PHONE.width / 2, 250);
	await page.mouse.wheel(0, -400);
	await page.clock.runFor(20_000);
	expect(
		(await page.evaluate(() => scrollY)) === place,
		"the page should not scroll behind the tutorial",
	);
	await tutorialButton(page, "Reglas").click();
	await tutorial(page).getByText("Tienes cuatro errores permitidos").waitFor();
	await tutorialButton(page, "Demostración").click();
	await tutorialButton(page, "Cerrar").click();
	await expectSame("closing it");
	await helpButton(page).click();
	await tutorial(page).waitFor();
	await page.keyboard.press("Escape");
	await expectSame("Escape");

	await helpButton(page).focus();
	await page.keyboard.press("Enter");
	await tutorialButton(page, "Reproducir").waitFor();
	const expectWaiting = async (scene: string) => {
		await page.clock.runFor(60_000);
		await settle(page);
		const now = (await tutorialState(page)).scene;
		expect(now === scene, `the demo should wait at ${scene}, got ${now}`);
	};
	await expectWaiting("start");
	await page.keyboard.press("Tab");
	for (const scene of scenesOf(puzzle).slice(1)) {
		await page.keyboard.press("Enter");
		await expectWaiting(scene);
	}
	expect(
		await tutorialButton(page, "Volver al juego").evaluate(
			(el) => el === document.activeElement,
		),
		"the button should keep the focus when it changes",
	);
	await page.keyboard.press("Enter");
	await expectSame("going through it with the keyboard");

	// Playing by itself, it waits from the moment that somebody takes the keyboard.
	await helpButton(page).click();
	await tutorialButton(page, "Pausar").waitFor();
	await page.keyboard.press("Tab");
	await tutorialButton(page, "Reproducir").waitFor();
	for (let i = 0; i < 12; i++) {
		await page.keyboard.press("Tab");
		expect(
			await page.evaluate(
				() =>
					document.activeElement === document.body ||
					(document.activeElement?.closest("dialog") !== null &&
						document.activeElement?.closest("[data-scene]") === null),
			),
			"the focus should stay on the tutorial's own buttons",
		);
	}
	await context.close();
	console.log(
		"✔ the tutorial opens in the middle of a game and leaves it as it was; with the keyboard it waits",
	);
}

/** Wins and stops the clock at the confetti, before the end screen. */
async function winUntilConfetti(browser: Browser): Promise<Page> {
	const context = await browser.newContext({ viewport: PHONE });
	const page = watched(await context.newPage());
	await page.clock.install({ time: noonOf(lastDay) });
	await page.goto(`${ORIGIN}${BASE}${pathOf(puzzle)}`);
	const last = puzzle.groups[3];
	for (const group of puzzle.groups.slice(0, 3))
		await solveGroup(page, puzzle, group);
	const board = page.getByLabel("Tablero").first();
	for (const name of last.words)
		await board.getByRole("button", { name, exact: true }).click();
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await page.getByRole("button", { name: "Enviar" }).click();
	// A little at a time: each step of the win waits for the page to draw the one before.
	const confetti = page.locator("[data-confetti]");
	for (let i = 0; i < 60 && (await confetti.count()) === 0; i++) {
		await page.clock.runFor(50);
		await settle(page);
	}
	return page;
}

/** Opened between the confetti and the end screen, it leaves the focus on the end screen, which opened meanwhile. */
async function tutorialOverEndJourney(browser: Browser) {
	const page = await winUntilConfetti(browser);
	await helpButton(page).click();
	await tutorial(page).waitFor();
	const end = page.locator("#end-title");
	await page.clock.runFor(2000);
	await settle(page);
	expect(
		(await end.count()) === 0,
		"the end screen should wait for the tutorial to close",
	);
	await page.keyboard.press("Escape");
	await untilTutorialCloses(page);
	await until(
		page,
		() => document.activeElement?.id === "end-title",
		"the focus to go to the end screen",
	);
	await page.keyboard.press("Tab");
	expect(
		await page.evaluate(
			() =>
				document.activeElement?.closest('[aria-labelledby="end-title"]') !==
				null,
		),
		"the next button should be one of the end screen",
	);
	await page.context().close();
	console.log("✔ closed over the end screen, the tutorial gives it the focus");
}

/** With reduced motion nothing runs or moves: the same scenes, by hand, each at its end. */
async function tutorialByHandJourney() {
	const context = await newVisitor({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = watched(await context.newPage());
	await page.clock.install({ time: noonOf(lastDay) });
	await page.goto(`${ORIGIN}${BASE}${pathOf(puzzle)}`);
	await tutorial(page).waitFor();
	const said = new Set<string>();
	for (const scene of scenesOf(puzzle)) {
		const before = await tutorialState(page);
		await page.clock.runFor(60_000);
		await settle(page);
		const now = await tutorialState(page);
		expect(
			now.scene === scene && JSON.stringify(now) === JSON.stringify(before),
			`${scene} should stay as it is under reduced motion`,
		);
		said.add(now.said);
		const moving = await page.evaluate(
			() =>
				document
					.getAnimations()
					.filter((a) => a.id === "flip" || a instanceof CSSAnimation).length,
		);
		expect(moving === 0, `${scene} should start no moves, found ${moving}`);
		if (scene === "end") break;
		expect(
			(await tutorialButton(page, "Pausar").count()) === 0,
			"there is nothing to pause under reduced motion",
		);
		await tutorialButton(page, "Siguiente").click();
	}
	expect(
		said.size === scenesOf(puzzle).length,
		"every scene should say its own sentence",
	);
	await tutorialButton(page, "Ver otra vez").click();
	await context.close();
	console.log(
		"✔ under reduced motion the tutorial goes by hand, without moves",
	);
}

/** What does not fit in the tutorial right now: the dialog scrolls, the board leaves its room, or a word leaves its tile. */
function tutorialProblems(dialog: Element): string[] {
	const problems: string[] = [];
	if (dialog.scrollWidth > dialog.clientWidth)
		problems.push("scrolls sideways");
	if (dialog.scrollHeight > dialog.clientHeight) problems.push("scrolls");
	const stage = dialog.querySelector("[data-scene]") as HTMLElement;
	const room = stage.getBoundingClientRect();
	const picture = stage.querySelector(":scope > * > *") as HTMLElement;
	const shown = picture.getBoundingClientRect();
	const said = dialog.querySelector("[aria-live]") as HTMLElement;
	if (said.scrollHeight > said.clientHeight + 1)
		problems.push("the sentence does not fit its room");
	if (stage.dataset.scene === "calendar") {
		const scale = shown.width / picture.offsetWidth;
		const sizes = [...stage.querySelectorAll("a, h2, th, td span span")].map(
			(el) => Number.parseFloat(getComputedStyle(el).fontSize) * scale,
		);
		const smallest = Math.min(...sizes);
		if (smallest < 9)
			problems.push(`the calendar has ${smallest.toFixed(1)}px letters`);
	}
	if (shown.bottom > room.bottom + 1 || shown.right > room.right + 1)
		problems.push("the board is larger than its room");
	for (const button of dialog.querySelectorAll("button")) {
		if (button.closest("[data-scene]")) continue;
		const box = button.getBoundingClientRect();
		const name = button.textContent || button.ariaLabel;
		if (box.top < 0 || box.bottom > innerHeight || box.right > innerWidth)
			problems.push(`${name} is out of sight`);
		if (box.height < 36) problems.push(`${name} is ${box.height}px tall`);
		if (button.scrollWidth > button.clientWidth)
			problems.push(`${name} does not fit its button`);
	}
	for (const [i, tile] of stage.querySelectorAll("[data-word]").entries()) {
		const box = tile.getBoundingClientRect();
		const range = document.createRange();
		range.selectNodeContents(tile.firstElementChild as Element);
		const text = range.getBoundingClientRect();
		if (text.left < box.left || text.right > box.right)
			problems.push(`tile ${i + 1} does not hold its word`);
	}
	return problems;
}

/** Every scene of every demo fits, from 320 px up, on a phone's side and with large letters, in light and dark, and calls the tiles what they are. */
async function tutorialLayoutJourney() {
	/** `letters`: how large the player has them, in percent. */
	const screens = [
		{ width: 320, height: 480, letters: 100 },
		{ width: 320, height: 568, letters: 100 },
		{ width: 320, height: 568, letters: 130 },
		{ width: 390, height: 664, letters: 100 },
		{ ...PHONE, letters: 100 },
		{ ...PHONE, letters: 200 },
		{ width: 667, height: 375, letters: 100 },
		{ width: 1280, height: 800, letters: 100 },
	];
	type Screen = (typeof screens)[number];
	const nameOf = ({ width, height, letters }: Screen) =>
		`${width}x${height}${letters === 100 ? "" : `-letters-${letters}`}`;
	const problems: string[] = [];
	let shots = 0;
	/** `only`: on one screen, and with the button to pause the demo, which reduced motion does without: the row with the least room. */
	const visit = async (p: Puzzle, i: number, only?: Screen) => {
		const context = await newVisitor({
			reducedMotion: only ? "no-preference" : "reduce",
			viewport: only ?? PHONE,
			colorScheme: i % 2 === 0 ? "light" : "dark",
			deviceScaleFactor: 2,
		});
		const page = watched(await context.newPage());
		const kind = only ? `${kindOf(p)}, playing` : kindOf(p);
		await page.goto(`${ORIGIN}${BASE}${pathOf(p)}`);
		await tutorial(page).waitFor();
		// From here on, each scene waits, and its name for the button is the longest one.
		if (only) await tutorialButton(page, "Pausar").click();
		await page.evaluate(() => document.fonts.ready);
		for (const [at, scene] of scenesOf(p).entries()) {
			for (const screen of only ? [only] : screens) {
				await page.setViewportSize(screen);
				// The board takes its new size in the next frame.
				await page.evaluate((letters) => {
					document.documentElement.style.fontSize = `${letters}%`;
					return new Promise((done) =>
						requestAnimationFrame(() => requestAnimationFrame(done)),
					);
				}, screen.letters);
				// On their way to their places, tiles can stick out for a moment.
				await finishAnimations(page);
				const size = nameOf(screen);
				for (const problem of await tutorial(page).evaluate(tutorialProblems))
					problems.push(`${kind}, ${scene} at ${size}: ${problem}`);
				if (only || screen.width > PHONE.width) continue;
				const shot = `tutorial-${kind}-${size}-${String(at + 1).padStart(2, "0")}-${scene}.png`;
				await page.screenshot({ path: join(EVIDENCE_DIR, shot) });
				shots++;
			}
			const text = await tutorial(page).innerText();
			const wrong =
				p.tiles === "pictogram" ? /palabra/i : /imagen|imágenes|dibujo/i;
			if (wrong.test(text))
				problems.push(`${kind}, ${scene} calls the tiles something else`);
			if (scene !== "end") await tutorialButton(page, "Siguiente").click();
		}
		await context.close();
	};
	await Promise.all([
		...TUTORIAL_KINDS.map((p, i) => visit(p, i)),
		...screens
			.filter(({ width }) => width <= PHONE.width)
			.map((screen) => visit(puzzle, 0, screen)),
	]);
	expect(
		problems.length === 0,
		`the tutorial should fit, got ${problems.length} problem(s):\n  ${problems.join("\n  ")}`,
	);
	console.log(
		`✔ every scene fits ${screens.map(nameOf).join(", ")} (${shots} screenshots, ${EVIDENCE_DIR}/tutorial-*.png)`,
	);
}

/** After one visit it opens without a network, in the section not seen yet and with the drawings of its boards. */
async function tutorialOfflineJourney(browser: Browser) {
	const { pages, context, open } = await phoneOn(browser, ROOT, newVisitor);
	const first = await open("/");
	await tutorialButton(first, "Saltar").click();
	await untilOffline(first);
	await first.close();
	pages.network = "down";
	for (const p of TUTORIAL_KINDS) {
		const page = await open(pathOf(p));
		await page.getByRole("main").getByRole("heading").first().waitFor();
		await settle(page);
		if ((await tutorial(page).count()) === 0) await helpButton(page).click();
		await tutorial(page).waitFor();
		for (const scene of scenesOf(p)) {
			await until(
				page,
				() => document.querySelector("dialog [data-scene]") !== null,
				scene,
			);
			if (scene !== "end") await tutorialButton(page, "Siguiente").click();
		}
		await page.evaluate(() => document.fonts.ready);
		const glyphs = DEMOS[isKids(p) ? "kids" : "ordinary"].pictogram.puzzle;
		if (p.tiles === "pictogram")
			expect(
				await page.evaluate(
					(text) => document.fonts.check('32px "Noto Emoji"', text),
					glyphs.words.join(""),
				),
				"the demo should have its drawings offline",
			);
		await page.close();
	}
	await context.close();
	pages.close();
	console.log("✔ the tutorial works offline, in both sections");
}

/** Init script: records into `window.heard` what a screen reader reads out by itself, which is whatever appears in a live region that it can reach. */
function recordHeard() {
	const heard: string[] = [];
	Object.assign(window, { heard });
	const hidden = '[aria-hidden="true"], [inert]';
	new MutationObserver((changes) => {
		const whole = new Set<Element>();
		for (const { target, addedNodes, type } of changes) {
			const from = target instanceof Element ? target : target.parentElement;
			// An alert is also read when it comes with its text.
			for (const node of addedNodes)
				if (node instanceof Element)
					for (const alert of [node, ...node.querySelectorAll("*")])
						if (alert.matches('[role="alert"]')) whole.add(alert);
			const region = from?.closest(
				'[role="status"], [role="alert"], [aria-live]',
			);
			if (!region || region.closest(hidden)) continue;
			// What is outside a modal dialog is not there for a screen reader.
			const modal = document.querySelector("dialog:modal");
			if (modal && !modal.contains(region)) continue;
			if (
				region.matches('[role="status"], [role="alert"], [aria-atomic="true"]')
			)
				whole.add(region);
			else
				for (const node of type === "characterData" ? [target] : addedNodes)
					if (node.textContent) heard.push(node.textContent);
		}
		for (const { textContent } of whole)
			if (textContent) heard.push(textContent);
	}).observe(document, { childList: true, characterData: true, subtree: true });
}

/** What has been read out since the last time. */
function heardNow(page: Page): Promise<string[]> {
	return page.evaluate(() =>
		(window as unknown as { heard: string[] }).heard.splice(0),
	);
}

/** Exactly these texts are read out, each once, and nothing else. */
async function expectHeard(
	page: Page,
	expected: readonly (string | RegExp)[],
	when: string,
) {
	const heard: string[] = [];
	for (let i = 0; i < 100 && heard.length < expected.length; i++) {
		heard.push(...(await heardNow(page)));
		await sleep(50);
	}
	await sleep(150);
	heard.push(...(await heardNow(page)));
	expect(
		heard.length === expected.length &&
			expected.every((text, i) =>
				typeof text === "string"
					? text === heard[i]
					: text.test(heard[i] as string),
			),
		`${when} a screen reader should say [${expected.join(" | ")}], got [${heard.join(" | ")}]`,
	);
}

async function untilFocusOn(locator: Locator, when: string) {
	for (let i = 0; i < 100; i++) {
		if (
			(await locator.count()) === 1 &&
			(await locator.evaluate((el) => el === document.activeElement))
		)
			return;
		await sleep(50);
	}
	const now = await locator.page().evaluate(() => {
		const { tagName, ariaLabel, textContent } =
			document.activeElement as HTMLElement;
		return `${tagName} "${(ariaLabel ?? textContent ?? "").slice(0, 40)}"`;
	});
	throw new Error(`✖ the focus should be on ${locator} ${when}, got ${now}`);
}

/** The ring on what has the focus: `ours`, `none`, or what is wrong with it. `color` is a CSS color, by default the one of `levels.ts`. */
function ringNow(page: Page, color = "var(--focus)"): Promise<string> {
	return page.evaluate((color) => {
		const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(
			document.activeElement as Element,
		);
		if (outlineStyle === "none") return "none";
		const probe = document.createElement("i");
		probe.style.cssText = `forced-color-adjust: none; color: ${color}`;
		document.body.append(probe);
		const wanted = `solid 3px ${getComputedStyle(probe).color}`;
		probe.remove();
		const ring = `${outlineStyle} ${outlineWidth} ${outlineColor}`;
		return ring === wanted ? "ours" : `${ring}, not ${wanted}`;
	}, color);
}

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

function endHeading(page: Page): Locator {
	return page.locator("dialog h2#end-title");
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

/** The question before the progress is erased, from the menu. */
async function openErase(page: Page): Promise<Locator> {
	await openMenu(page);
	await menu(page).getByRole("menuitem", { name: "Borrar progreso" }).click();
	const question = page.getByRole("alertdialog", {
		name: "¿Borrar tu progreso?",
	});
	await question.waitFor();
	return question;
}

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

/** `Contar este dispositivo`, on the page about privacy. */
function countSwitch(page: Page): Locator {
	return page.getByRole("switch", { name: "Contar este dispositivo" });
}

/** The switch says whether the device counts, and that is what is kept. */
async function expectSwitch(page: Page, on: boolean, when: string) {
	await countSwitch(page)
		.and(page.getByRole("switch", { checked: on }))
		.waitFor()
		.catch(() => {
			throw new Error(`✖ the switch should be ${on ? "on" : "off"} ${when}`);
		});
	const kept = await page.evaluate(() => localStorage.getItem("skipgc"));
	expect(
		kept === (on ? null : "t"),
		`the device should ${on ? "count" : "be left out"} ${when}, got ${kept}`,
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

/** The question has the focus on `Cancelar`, wherever that is, and starts with its title. */
async function expectAtTop(page: Page, when: string) {
	const question = page.getByRole("alertdialog");
	await untilFocusOn(
		question.getByRole("button", { name: "Cancelar" }),
		"when the question opens",
	);
	// Safari scrolls to what has the focus a moment later.
	await sleep(100);
	const scrolled = await question.evaluate((el) => el.scrollTop);
	expect(
		scrolled === 0,
		`the question should open at its top ${when}, got ${scrolled}px further down`,
	);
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

// ---- Errors, and saves that cannot be read (docs/adr/0027 and 0028) ----

/**
 * Makes the site's own code throw wherever it would show one of these texts, so
 * that any part of the real build can break, until `mend`. A name with a dot is
 * a method that is not there when it is called.
 */
async function breakAt(page: Page, texts: readonly string[]) {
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

/** What says over the page that something went wrong on it. */
function troubleNotice(page: Page): Locator {
	return page.getByRole("alertdialog", { name: "Algo salió mal" });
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

// ---- End of errors and saves ----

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

/** Where a named part of the page is while one page turns into the next: x, y, width and height, at the start and at the end. */
type Way = { from: number[]; to: number[] };
/** One change of page, as `recordChanges` saw it. */
interface SeenChange {
	type: string;
	/** What has a name of its own, from the back to the front, and the way that it goes. */
	parts: Record<string, Way>;
	/** How far aside the old board ends, and the new one begins. */
	boards: { old: number; new: number };
	/** Animations of the page itself, which a restored game should not start. */
	inGame: number;
	/** For how long the page stood still, and how long the animation takes after that, in milliseconds. */
	frozen: number;
	lasts: number;
	ready: boolean;
	over: boolean;
	error: string;
}
type ChangesWindow = {
	changes: SeenChange[];
	/** Stops every change of page at its start, until something ends it. */
	hold: boolean;
};

/** Runs in the page: writes down every change that is animated. */
function recordChanges() {
	const { changes } = Object.assign(window as unknown as ChangesWindow, {
		changes: [],
		hold: false,
	});
	const start = document.startViewTransition.bind(document);
	const now = () => Number(document.timeline.currentTime);
	const styleOf = (part: string) =>
		getComputedStyle(document.documentElement, `::view-transition-${part}`);
	const boxNow = (name: string) => {
		const { transform, width, height } = styleOf(`group(${name})`);
		const { e, f } = new DOMMatrix(transform);
		return [e, f, Number.parseFloat(width), Number.parseFloat(height)];
	};
	const asideNow = (part: string) => new DOMMatrix(styleOf(part).transform).e;
	document.startViewTransition = (options) => {
		const { types } = options as StartViewTransitionOptions;
		const began = now();
		const change: SeenChange = {
			type: [...(types ?? [])].join(" "),
			parts: {},
			boards: { old: 0, new: 0 },
			inGame: 0,
			frozen: 0,
			lasts: 0,
			ready: false,
			over: false,
			error: "",
		};
		changes.push(change);
		const transition = start(options);
		transition.updateCallbackDone.then(() => {
			change.frozen = now() - began;
		});
		transition.ready.then(
			() => {
				// It can become another one when the new page is there.
				change.type = [...transition.types].join(" ");
				const all = document.getAnimations();
				const pseudo = (animation: Animation) =>
					(animation.effect as KeyframeEffect).pseudoElement ?? "";
				const drawn = all.filter((a) => pseudo(a).startsWith("::view"));
				const names = new Set(
					drawn.map((a) => pseudo(a).match(/\((.*)\)/)?.[1] ?? ""),
				);
				change.inGame = all.filter((a) =>
					(a.effect as KeyframeEffect).target?.closest("main"),
				).length;
				const endOf = (a: Animation) =>
					Number(a.effect?.getComputedTiming().endTime);
				change.lasts = Math.max(...drawn.map(endOf));
				const at = (end: boolean) => {
					for (const a of drawn) a.currentTime = end ? endOf(a) - 0.01 : 0;
				};
				for (const a of drawn) a.pause();
				at(true);
				const to = [...names].map(boxNow);
				change.boards.old = asideNow("old(board)");
				at(false);
				change.boards.new = asideNow("new(board)");
				for (const [i, name] of [...names].entries())
					change.parts[name] = { from: boxNow(name), to: to[i] ?? [] };
				if (!(window as unknown as ChangesWindow).hold)
					for (const a of drawn) a.play();
				change.ready = true;
			},
			(error) => {
				change.error = error.name;
			},
		);
		transition.finished.then(() => {
			change.over = true;
		});
		return transition;
	};
}

/** Somebody who moves around the site with animations, on the last day with puzzles or another. */
async function traveller(
	newContext: Browser["newContext"],
	{
		options = {} as Parameters<Browser["newContext"]>[0],
		at = noonOf(lastDay),
		saved = [] as [string, string][],
		site = ORIGIN,
	} = {},
) {
	const context = await newContext({ viewport: PHONE, ...options });
	await context.addInitScript(recordChanges);
	await context.addInitScript(
		(entries) => {
			if (origin === "null") return;
			for (const [key, value] of entries)
				if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[
			["conexiones:tutorial", "true"],
			["conexiones:tutorial:kids", "true"],
			...saved,
		] as [string, string][],
	);
	const page = watched(await context.newPage());
	await page.clock.setSystemTime(at);
	const changes = () =>
		page.evaluate(() => (window as unknown as ChangesWindow).changes);
	let seen = 0;
	return {
		page,
		open: async (path: string) => {
			await page.goto(`${site}${BASE}${path}`);
			seen = 0;
		},
		/** The change of page since the last look, once it is over or, when it is held, at its start. */
		change: async (what: string, held = false) => {
			await until(
				page,
				(arg) => {
					const { changes } = window as unknown as ChangesWindow;
					const [seen, held] = JSON.parse(arg);
					return (
						changes.length > seen &&
						changes.every((c, i) => c.over || (held && i === seen && c.ready))
					);
				},
				`the animation ${what}`,
				JSON.stringify([seen, held]),
			);
			const all = await changes();
			const [change, ...more] = all.slice(seen);
			seen = all.length;
			expect(
				change &&
					more.length === 0 &&
					change.error === "" &&
					change.lasts <= 350,
				`there should be one animation of 350 ms at most ${what}, got ${JSON.stringify([change, ...more])}`,
			);
			return change;
		},
		/** Asserts that nothing has moved since the last look. */
		expectNone: async (what: string) => {
			// Longer than the router needs, so that one would have begun.
			await sleep(150);
			const more = (await changes()).slice(seen);
			expect(
				more.length === 0,
				`nothing should be animated ${what}, got ${more.map((c) => c.type)}`,
			);
		},
		hold: (hold: boolean) =>
			page.evaluate((hold) => {
				(window as unknown as ChangesWindow).hold = hold;
			}, hold),
		/** All the changes so far, once none is running: for a player who does not wait. */
		all: async () => {
			await until(
				page,
				() => (window as unknown as ChangesWindow).changes.every((c) => c.over),
				"every animation to end",
			);
			const all = await changes();
			seen = all.length;
			return all;
		},
		close: () => context.close(),
	};
}

/** In Chromium and in Safari's engine at once. */
async function inBothEngines(
	journey: (newContext: Browser["newContext"], engine: string) => Promise<void>,
): Promise<string> {
	const safari = await openBrowser("webkit");
	try {
		await Promise.all([
			journey(newVisitor, "Chromium"),
			journey(visitorsOf(safari), "WebKit"),
		]);
		return `WebKit ${safari.version()}`;
	} finally {
		await safari.close();
	}
}

function near(
	a: readonly number[] = [],
	b: readonly number[] = [],
	by = 1.5,
): boolean {
	return (
		a.length === b.length && a.every((n, i) => Math.abs(n - (b[i] ?? 0)) <= by)
	);
}

async function placeOf(locator: Locator): Promise<number[]> {
	const { x, y, width, height } = await boxOf(locator);
	return [x, y, width, height];
}

/** A day of either calendar, and a row of the archive, grow into their puzzle, and going back shrinks it into them, with the page and the focus where they were. */
async function openAndCloseJourney() {
	const today = puzzlesFor(lastDay);
	const [early] = inMonth(playable, monthOf(dateOf(lastDay)));
	const played = today[1] ?? puzzle;
	const kidsDay = kidsPuzzles.findLast((p) => dayOf(p.date) <= lastDay);
	expect(early, "the last month should have a puzzle");
	const version = await inBothEngines(async (newContext, engine) => {
		const visitor = await traveller(newContext, {
			saved: savedGame(played, "playing"),
		});
		const { page, open, change, expectNone } = visitor;
		const main = page.locator("main");
		const thereAndBack = async (
			from: Locator,
			path: string,
			what: string,
			look = async (_: SeenChange) => {},
		) => {
			await open(path);
			await from.waitFor();
			await sleep(300);
			await from.scrollIntoViewIfNeeded();
			const box = await placeOf(from);
			const y = await page.evaluate(() => scrollY);
			await from.click();
			const opened = await change(`from ${what} in ${engine}`);
			const { puzzle: grown } = opened.parts;
			expect(
				opened.type === "open" &&
					near(grown?.from, box) &&
					near(grown?.to, await placeOf(main)),
				`${what} should grow from ${box} into the page in ${engine}, got ${opened.type} ${JSON.stringify(grown)}`,
			);
			expect(
				opened.inGame === 0,
				`no tile should move in the page that opens from ${what} in ${engine}, got ${opened.inGame} animations`,
			);
			await look(opened);
			const page1 = await placeOf(main);
			await page.goBack();
			const closed = await change(`back to ${what} in ${engine}`);
			const { puzzle: shrunk } = closed.parts;
			expect(
				closed.type === "close" &&
					near(shrunk?.from, page1) &&
					near(shrunk?.to, box),
				`the puzzle should shrink into ${what} at ${box} in ${engine}, got ${closed.type} ${JSON.stringify(shrunk)}`,
			);
			expect(
				near(await placeOf(from), box) &&
					(await page.evaluate(() => scrollY)) === y,
				`the page should be where it was after going back to ${what} in ${engine}`,
			);
			await untilFocusOn(from, `after going back in ${engine}`);
			expect(
				(await page.locator('[style*="view-transition"]').count()) === 0,
				`no name should stay on ${what} in ${engine}`,
			);
		};
		const row = (p: Puzzle) =>
			archiveList(page).getByRole("link", {
				name: new RegExp(`#${p.id}(?!\\d)`),
			});
		await thereAndBack(
			calendarDay(page, early.date).getByRole("link"),
			"/archivo",
			"a day",
			async () => {
				await untilFocusOn(main.locator("h1"), `in the puzzle in ${engine}`);
				await page.keyboard.press("ArrowDown");
				await untilFocusOn(
					page.getByLabel("Tablero").locator("[data-word]").first(),
					`at the first arrow in ${engine}`,
				);
			},
		);
		await thereAndBack(row(played), "/archivo", "a row with a game");
		if (kidsDay)
			await thereAndBack(
				calendarDay(page, kidsDay.date).getByRole("link"),
				"/ninos/dias",
				"a day for children",
			);
		// After a look at another puzzle of the day, back is still the day.
		if (today.length > 1) {
			const day = calendarDay(page, dateOf(lastDay)).getByRole("link");
			await open("/archivo");
			await day.click();
			await change(`into today in ${engine}`);
			await daySwitch(page).getByRole("link").last().click();
			await change(`to its last puzzle in ${engine}`);
			await page.goBack();
			const { type, parts } = await change(`back from it in ${engine}`);
			expect(
				type === "close" && near(parts.puzzle?.to, await placeOf(day)),
				`the day's other puzzles should shrink into it too in ${engine}, got ${type}`,
			);
		}
		await page.getByRole("button", { name: "Fácil", exact: true }).click();
		await expectNone(`for another filter in ${engine}`);
		await visitor.close();

		// The end screen of a finished puzzle opens over what grows.
		const winner = await traveller(newContext, {
			saved: savedGame(played, "won"),
		});
		await winner.open("/archivo");
		await archiveList(winner.page)
			.getByRole("link", { name: new RegExp(`#${played.id}(?!\\d)`) })
			.click();
		const { type, parts } = await winner.change(`into a win in ${engine}`);
		expect(
			type === "open" && Object.keys(parts).at(-1) === "end-screen",
			`the end screen should be in front in ${engine}, got ${type} with ${Object.keys(parts)}`,
		);
		await winner.close();
	});
	console.log(
		`✔ days and rows grow into their puzzle and it shrinks back into them, also in Safari's engine (${version})`,
	);
}

/** Every link from a puzzle to the list of its section shrinks it into its day, or into its row where the day is not whole in sight, or only fades. The list opens where it always does, the focus is where it always is, and a list that the player comes back to stays where it was. */
async function closeByLinkJourney() {
	const SAFARI = { width: 390, height: 664 };
	const bar = (page: Page) =>
		page.getByRole("banner").getByRole("link", { name: /^(Archivo|Días)$/ });
	const inEnd = (page: Page) =>
		page.getByRole("dialog").getByRole("link", { name: "Archivo" });
	/** A month in which today is above the screen when the archive opens, and then in sight. */
	const early = dates.find((date) => Number(date.slice(8)) < 8);
	const late = dates.findLast(
		(date) =>
			monthOf(date) === monthOf(early ?? "") && Number(date.slice(8)) > 24,
	);
	expect(early && late, "a month should have puzzles at its start and its end");
	const [first] = puzzlesOn(playable, early);
	const [finished] = puzzlesOn(playable, late);
	expect(first && finished, "those days should have puzzles");
	const today = dateOf(lastDay);
	const isAway = (p: Puzzle) => monthOf(p.date) !== monthOf(today);
	const away = playable.find(isAway);
	const kidsToday = kidsPuzzles.findLast((p) => dayOf(p.date) <= lastDay);
	const kidsAway = kidsPuzzles.find((p) => p.date < today && isAway(p));
	interface Case {
		path: string;
		at: string;
		into: "day" | "row" | "nothing";
		link?: typeof bar;
		/** On a screen just so high that the archive opens on today's rows with today cut in half in the calendar. */
		cut?: boolean;
	}
	const day = (p: Puzzle | undefined, path = p && pathOf(p)): Case[] =>
		path ? [{ path, at: today, into: "day" }] : [];
	const cases: Case[] = [
		{ path: "/", at: late, into: "day" },
		{ path: "/", at: early, into: "row" },
		{ path: "/", at: early, into: "row", cut: true },
		{ path: pathOf(first), at: late, into: "nothing" },
		{ path: pathOf(finished), at: late, into: "day", link: inEnd },
		...day(away),
		...day(kidsToday, "/ninos"),
		...day(kidsAway),
	];
	const version = await inBothEngines(async (newContext, engine) => {
		const heightThatCuts = async (at: string) => {
			const { page, open, close } = await traveller(newContext, {
				at: noonOf(dayOf(at)),
			});
			await open("/archivo");
			const rows = page.locator(`div:has(> #day-${at})`);
			await rows.waitFor();
			const [, top = 0, , height = 0] = await placeOf(rows);
			const [, day = 0, , half = 0] = await placeOf(calendarDay(page, at));
			await close();
			// The archive leaves 16 px under today's rows.
			return Math.round(top + height + 16 - (day + half / 2));
		};
		const close = async ({ path, at, into, link = bar, cut }: Case) => {
			const what = `from ${path} on ${at}${cut ? ", cut in half," : ""} in ${engine}`;
			const viewport = {
				...SAFARI,
				...(cut ? { height: await heightThatCuts(at) } : {}),
			};
			const visitor = await traveller(newContext, {
				at: noonOf(dayOf(at)),
				options: { viewport },
				saved: savedGame(finished, link === inEnd ? "won" : "playing"),
			});
			const { page, open, change } = visitor;
			await open(path);
			const game = page.locator("main [data-day]");
			const { day = "", puzzle: number } = await game.evaluate((el) => ({
				...(el as HTMLElement).dataset,
			}));
			await link(page).waitFor();
			const from = await placeOf(page.locator("main"));
			await link(page).click();
			const { type, parts } = await change(what);
			if (into === "nothing")
				expect(type === "fade", `it should only fade ${what}, got ${type}`);
			else {
				const target =
					into === "day"
						? calendarDay(page, day).getByRole("link")
						: archiveList(page).locator(`a[href$="/rompecabezas/${number}"]`);
				const box = await placeOf(target);
				const [, top = 0, , height = 0] = box;
				expect(
					type === "close" &&
						near(parts.puzzle?.from, from) &&
						near(parts.puzzle?.to, box) &&
						top >= 0 &&
						top + height <= viewport.height,
					`the puzzle should shrink into its ${into} at ${box} ${what}, got ${type} ${JSON.stringify(parts.puzzle)}`,
				);
			}
			const todays = page.locator(`div:has(> #day-${at})`);
			if ((await todays.count()) > 0) {
				const [, top = 0, , height = 0] = await placeOf(todays);
				expect(
					top >= 0 && top + height <= viewport.height,
					`today's rows should all be in sight ${what}, got ${top} to ${top + height}`,
				);
			}
			if (cut) {
				const [, top = 0, , height = 0] = await placeOf(calendarDay(page, at));
				expect(
					top < 0 && top + height > 0,
					`the day should be cut by the top of the screen ${what}, got ${top} to ${top + height}`,
				);
			}
			if (link === inEnd) {
				await untilFocusOn(page.locator("main h1"), what);
				await page.keyboard.press("ArrowRight");
				await untilFocusOn(
					page.locator(
						'[data-date][tabindex="0"], [data-date] a[tabindex="0"]',
					),
					`at the first arrow ${what}`,
				);
			} else
				await untilFocusOn(
					// On a Mac, WebKit does not focus a link that is clicked. On Linux it does.
					engine === "WebKit" && process.platform === "darwin"
						? page.locator("main h1")
						: link(page),
					what,
				);

			// The list stays where it was, with neither the day nor the row in sight.
			if (path === "/" && into === "day") {
				await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
				await sleep(200);
				const left = await page.evaluate(() => scrollY);
				await page.goBack();
				await change(`back to the puzzle ${what}`);
				await page.goForward();
				const again = await change(`forward to the list ${what}`);
				const y = await page.evaluate(() => scrollY);
				expect(
					again.type === "fade" && Math.abs(y - left) <= 1,
					`the list should come back at ${left} with a fade ${what}, got ${again.type} at ${y}`,
				);
			}
			await visitor.close();
		};
		await Promise.all(cases.map(close));
	});
	console.log(
		`✔ every link to the archive or the days shrinks the puzzle into its day or its row, and moves no page, also in Safari's engine (${version})`,
	);
}

/** The day with the most puzzles, on a page that has not been scrolled. */
function fullestDay(): Puzzle[] {
	const [date] = [...dates].sort(
		(a, b) => puzzlesFor(dayOf(b)).length - puzzlesFor(dayOf(a)).length,
	);
	return puzzlesFor(dayOf(date as string));
}

/** From one of the day's puzzles to another the boards slide, to the side where the row has it, and nothing above them does. */
async function slideJourney() {
	const day = fullestDay();
	const [first, second] = day;
	const last = day.at(-1);
	if (!first || !second || !last) return;
	const version = await inBothEngines(async (newContext, engine) => {
		const visitor = await traveller(newContext, {
			at: noonOf(dayOf(first.date)),
			saved: savedGame(first, "won"),
		});
		const { page, open, change } = visitor;
		const links = daySwitch(page).getByRole("link");
		const go = async (
			link: Locator,
			to: Puzzle,
			expected: "later" | "earlier",
		) => {
			const what = `to #${to.id} in ${engine}`;
			await link.click();
			const { type, parts, boards, inGame } = await change(what);
			const side = expected === "later" ? 1 : -1;
			expect(
				type === expected &&
					Math.sign(boards.new) === side &&
					Math.sign(boards.old) === -side,
				`the boards should go by ${expected} ${what}, got ${type} ${JSON.stringify(boards)}`,
			);
			for (const name of ["bar", "about", "day"])
				expect(
					near(parts[name]?.from, parts[name]?.to, 0.5),
					`${name} should stay still ${what}, got ${JSON.stringify(parts[name])}`,
				);
			// In the middle of its line, it makes room for a wider mark next to it.
			const { title, number, current } = parts;
			for (const part of [title, number])
				expect(
					part &&
						part.from[1] === part.to[1] &&
						Math.abs((part.from[0] ?? 0) - (part.to[0] ?? 0)) < 40,
					`the title should not slide ${what}, got ${JSON.stringify(part)}`,
				);
			const place = await placeOf(links.nth(day.indexOf(to)));
			expect(
				near(current?.to, place, 2.5) && !near(current?.from, place, 2.5),
				`the mark should go to the current type ${what}, got ${JSON.stringify(current)} for ${place}`,
			);
			expect(inGame === 0, `no tile should move by itself ${what}`);
			await dailyHeading(page, to.id).waitFor();
			await untilFocused(page, to, what);
		};
		await open(`/rompecabezas/${first.id}`);
		// Off the end screen, which goes first.
		await go(
			page.getByRole("dialog").getByRole("link", { name: /^Siguiente: / }),
			second,
			"later",
		);
		await open(`/?numero=${second.id}`);
		await links.first().waitFor();
		await go(links.last(), last, "later");
		await go(links.nth(1), second, "earlier");
		await visitor.close();
	});
	console.log(
		`✔ a day's puzzles slide past under a title that stays, also in Safari's engine (${version})`,
	);
}

/** Another month of either calendar comes from its side, under a name and between buttons that stay. What is below goes to its new place, and the page does not scroll. No tap is lost on the way. */
async function monthsJourney() {
	const newest = monthOf(dateOf(lastDay));
	/** The archive goes on to the current month: these are there, without puzzles. */
	const next = nextMonth(newest);
	const last = nextMonth(nextMonth(next));
	const kidsNewest = monthOf(
		kidsPuzzles
			.map(({ date }) => date)
			.sort()
			.at(-1) ?? "",
	);
	const at = noonOf(dayOf(`${last}-15`));
	const version = await inBothEngines(async (newContext, engine) => {
		const nameOf = (page: Page) => page.locator("#calendar-month");
		const step = (page: Page, by: 1 | -1) =>
			page.getByRole("button", {
				name: by === 1 ? "Mes siguiente" : "Mes anterior",
			});
		const expectMonth = (page: Page, month: Month, what: string) =>
			until(
				page,
				(arg) => {
					const [name, month] = JSON.parse(arg);
					return (
						document.querySelector("#calendar-month")?.textContent === name &&
						new URL(location.href).searchParams.get("mes") === month
					);
				},
				`${month} ${what}`,
				JSON.stringify([monthName(month), month]),
			);

		/** There and back between two months, with the buttons and with the keys. */
		const look = async (path: string, earlier: Month, below: string[]) => {
			const later = nextMonth(earlier);
			const { page, open, change, close } = await traveller(newContext, { at });
			const parts: Record<string, Locator> = {
				mark: nameOf(page),
				back: step(page, -1),
				on: step(page, 1),
				legend: page
					.getByRole("list", { name: "Lo que dice cada marca" })
					.locator(".."),
				about: page.locator("#open-puzzles").locator(".."),
				filters: page.locator("main fieldset"),
				list: page.locator("main section[aria-labelledby=open-puzzles]"),
			};
			const places = async () => {
				const all: Record<string, number[]> = {
					page: [await page.evaluate(() => scrollY)],
				};
				for (const name of ["mark", "back", "on", ...below])
					all[name] = await placeOf(parts[name] as Locator);
				return all;
			};
			const go = async (
				by: 1 | -1,
				how: string,
				press: () => Promise<unknown>,
				focus?: string,
			) => {
				const what = `with ${how} on ${path} in ${engine}`;
				const before = await places();
				await press();
				const { type, parts: ways, boards } = await change(what);
				expect(
					type === (by === 1 ? "later" : "earlier") &&
						Math.sign(boards.new) === by &&
						Math.sign(boards.old) === -by,
					`the days should come from their side ${what}, got ${type} ${JSON.stringify(boards)}`,
				);
				await expectMonth(page, by === 1 ? later : earlier, what);
				const after = await places();
				for (const name of ["mark", "back", "on", "page"])
					expect(
						near(before[name], after[name], 0.5),
						`${name} should stay where it was ${what}, got ${before[name]} and ${after[name]}`,
					);
				for (const name of ["mark", ...below])
					expect(
						near(ways[name]?.from, before[name]) &&
							near(ways[name]?.to, after[name]),
						`${name} should go from ${before[name]} to ${after[name]} ${what}, got ${JSON.stringify(ways[name])}`,
					);
				if (focus)
					await untilFocusOn(page.locator(`[data-date="${focus}"]`), what);
			};
			await open(`${path}?mes=${earlier}`);
			await nameOf(page).waitFor();
			await page.evaluate(() => scrollTo(0, 40));
			await go(1, "the button", () => step(page, 1).click());
			await go(-1, "the button", () => step(page, -1).click());
			const lastDate = dateOf(dayOf(`${later}-01`) - 1);
			await page
				.locator(`[data-date="${lastDate}"]`)
				.evaluate((day) => (day as HTMLElement).focus({ preventScroll: true }));
			const key = (name: string) => () => page.keyboard.press(name);
			await go(1, "→", key("ArrowRight"), `${later}-01`);
			await go(-1, "←", key("ArrowLeft"), lastDate);
			await go(1, "→", key("ArrowRight"), `${later}-01`);
			await go(-1, "RePág", key("PageUp"), `${earlier}-01`);
			await go(1, "AvPág", key("PageDown"), `${later}-01`);
			await close();
		};

		const quick = async () => {
			const { page, open, change, hold, all, close } = await traveller(
				newContext,
				{ at },
			);
			const what = `after quick taps in ${engine}`;
			await open(`/archivo?mes=${newest}`);
			const [on, back] = await Promise.all(
				([1, -1] as const).map(async (by) => {
					const { x, y, width, height } = await boxOf(step(page, by));
					return () => page.mouse.click(x + width / 2, y + height / 2);
				}),
			);
			if (!on || !back) return;
			for (const tap of [on, on, on]) await tap();
			await expectMonth(page, last, what);
			const errors = (await all()).flatMap(({ error }) => error || []);
			expect(
				errors.every((error) => error === "AbortError"),
				`quick taps should only cut animations short ${what}, got ${errors}`,
			);
			// In the middle of an animation, a tap and then a key.
			await hold(true);
			await back();
			await change(`that is held in ${engine}`, true);
			await back();
			await expectMonth(page, next, `after a tap in ${engine}`);
			await page.locator(`[data-date="${next}-01"]`).focus();
			await page.keyboard.press("ArrowLeft");
			await expectMonth(page, newest, `after a key in ${engine}`);
			await untilFocusOn(
				page.locator(`[data-date="${dateOf(lastDay)}"]`),
				`after a key in an animation in ${engine}`,
			);
			await close();
		};
		await Promise.all([
			look("/archivo", newest, ["legend", "about", "filters", "list"]),
			look("/ninos/dias", nextMonth(kidsNewest, -1), ["legend"]),
			quick(),
		]);
	});
	console.log(
		`✔ the months of both calendars slide past under a name that stays, and no tap is lost, also in Safari's engine (${version})`,
	);
}

/** The first tap or key ends an animation and does what it always does; whoever taps through a day's puzzles ends on the last one. */
async function goOnJourney() {
	const day = fullestDay();
	const [first, second] = day;
	const last = day.at(-1);
	if (!first || !second || !last) return;
	const version = await inBothEngines(async (newContext, engine) => {
		for (const hasTouch of [false, true]) {
			const by = `with a ${hasTouch ? "finger" : "mouse"} in ${engine}`;
			const visitor = await traveller(newContext, {
				at: noonOf(dayOf(first.date)),
				options: { hasTouch },
			});
			const { page, open, change, hold, all } = visitor;
			const links = daySwitch(page).getByRole("link");
			const tiles = page.getByLabel("Tablero").locator("[data-word]");
			/** Where it is, without waiting for it to stand still or be free. */
			const pressAt = ([x = 0, y = 0, width = 0, height = 0]: number[]) => {
				const at = [x + width / 2, y + height / 2] as const;
				return hasTouch ? page.touchscreen.tap(...at) : page.mouse.click(...at);
			};
			const press = async (target: Locator) => pressAt(await placeOf(target));
			const ended = (what: string) =>
				until(
					page,
					() =>
						(window as unknown as ChangesWindow).changes.every((c) => c.over),
					`${what} to end the animation ${by}`,
				);
			await open("/");
			await links.first().waitFor();
			await hold(true);
			await press(links.nth(1));
			await change(`that is held ${by}`, true);
			await press(tiles.nth(5));
			await ended("a tap on a tile");
			await untilCount(pressed(page.getByLabel("Tablero")), 1, "the tap");
			expect(
				(await tiles.nth(5).getAttribute("aria-pressed")) === "true",
				`the tile under it should get the tap ${by}`,
			);
			await press(links.last());
			await change(`that is held again ${by}`, true);
			await press(links.first());
			await change(`after a tap on a link in another ${by}`, true);
			await dailyHeading(page, first.id).waitFor();
			await page.keyboard.press("ArrowDown");
			await ended("a key");
			await untilFocusOn(tiles.first(), `after a key in an animation ${by}`);
			await press(links.nth(1));
			await change(`before the menu ${by}`, true);
			await press(page.getByRole("button", { name: "Menú" }));
			await page.getByRole("menu").waitFor();
			await page.keyboard.press("Escape");

			// Nobody waits for the animation before the next tap. WebKit makes no click of a press on what is gone at the release, with or without animations, and this mouse is quicker than any hand: it waits for the page.
			await hold(false);
			const places = await Promise.all((await links.all()).map(placeOf));
			for (const p of [...day, first, last]) {
				await pressAt(places[day.indexOf(p)] ?? []);
				if (!hasTouch) await dailyHeading(page, p.id).waitFor();
			}
			await dailyHeading(page, last.id).waitFor();
			const errors = (await all()).flatMap(({ error }) => error || []);
			expect(
				errors.every((error) => error === "AbortError"),
				`quick taps should only cut animations short ${by}, got ${errors}`,
			);
			await sleep(200);
			expect(
				(await dailyHeading(page, last.id).count()) === 1 &&
					new URL(page.url()).searchParams.get("numero") === String(last.id),
				`quick taps should end on the last one ${by}, got ${page.url()}`,
			);
			await visitor.close();
		}
	});
	console.log(
		`✔ no tap or key waits for an animation or is lost in it, also in Safari's engine (${version})`,
	);
}

/** What only fades, and when nothing moves: asked for less motion, after a swipe that the browser has animated itself, in a browser without this, and while a month is on its way. */
async function otherChangesJourney() {
	const away = playable.find(
		(p) => monthOf(p.date) !== monthOf(dateOf(lastDay)),
	);
	const version = await inBothEngines(async (newContext, engine) => {
		const still = async (
			what: string,
			options: Parameters<Browser["newContext"]>[0],
			prepare: () => void = () => {},
		) => {
			const { page, open, expectNone, close } = await traveller(newContext, {
				options,
			});
			await page.addInitScript(prepare);
			await open("/archivo");
			for (const name of ["Mes anterior", "Mes siguiente"])
				await page.getByRole("button", { name }).click();
			await calendarDay(page, dateOf(lastDay)).getByRole("link").click();
			await dailyHeading(page, todayId(lastDay)).waitFor();
			await daySwitch(page).getByRole("link").last().click();
			await dailyHeading(page, puzzlesFor(lastDay).at(-1)?.id).waitFor();
			await page.goBack();
			await archiveList(page).waitFor();
			await expectNone(`${what} in ${engine}`);
			await close();
		};
		const fades = async () => {
			const { page, open, change, expectNone, close } =
				await traveller(newContext);
			await open("/");
			await daySwitch(page).waitFor();
			const bar = page.getByRole("banner");
			await bar.getByRole("link", { name: "Niños" }).click();
			const { type, parts } = await change(`to the kids section in ${engine}`);
			expect(
				type === "fade" && near(parts.bar?.from, parts.bar?.to, 0.5),
				`the top bar should stay still in a fade in ${engine}, got ${type} ${JSON.stringify(parts.bar)}`,
			);
			await page.goBack();
			await change(`back from it in ${engine}`);
			await bar.getByRole("link", { name: "Archivo" }).click();
			await change(`to the archive in ${engine}`);
			await calendarDay(page, dateOf(lastDay)).getByRole("link").click();
			await change(`into a day in ${engine}`);
			// Safari has already moved the page under the finger.
			await page.evaluate(() =>
				Object.defineProperty(
					PopStateEvent.prototype,
					"hasUAVisualTransition",
					{
						get: () => true,
					},
				),
			);
			await page.goBack();
			await archiveList(page).waitFor();
			await expectNone(`after a swipe back in ${engine}`);
			await calendarDay(page, dateOf(lastDay)).getByRole("link").click();
			expect(
				(await change(`after the swipe in ${engine}`)).type === "open",
				`a tap after a swipe should open the day again in ${engine}`,
			);
			await close();
		};
		const late = async () => {
			if (!away) return;
			const pages = await servePages(ROOT, 0);
			const { page, open, change, expectNone, close } = await traveller(
				newContext,
				{ site: pages.origin },
			);
			await open(`/archivo?mes=${monthOf(away.date)}`);
			await archiveList(page).getByRole("link").first().waitFor();
			// Not from what this page has: a page of its own, which only knows the last month.
			await open("/archivo");
			pages.sticks = (file) => file.includes(`/${monthFileOf(away)}-`);
			pages.network = "stuck";
			await page.route(new RegExp(`/${monthFileOf(away)}-`), (route) =>
				route.continue(),
			);
			const back = page.getByRole("button", { name: "Mes anterior" });
			const day = calendarDay(page, away.date).getByRole("link");
			while ((await day.count()) === 0) {
				await back.click();
				const { type, frozen } = await change(`to a late month in ${engine}`);
				expect(
					type === "earlier" && frozen < 500,
					`the calendar should not stand still for a month in ${engine}, got ${type} after ${frozen} ms`,
				);
			}
			await day.click();
			await expectNone(`while the month is on its way in ${engine}`);
			const { type, frozen } = await change(`without the month in ${engine}`);
			expect(
				type === "open" && frozen < 500,
				`the page should not stand still for a month in ${engine}, got ${type} after ${frozen} ms`,
			);
			pages.network = "up";
			await page.getByLabel("Tablero").locator("[data-word]").first().waitFor();
			await expectNone(`when the month comes in ${engine}`);
			await close();
			pages.close();
		};
		await Promise.all([
			fades(),
			late(),
			still("for less motion", { reducedMotion: "reduce" }),
			still("in a browser without it", {}, () => {
				CSS.supports = () => false;
			}),
		]);
	});
	console.log(
		`✔ other pages fade, and nothing moves when it should not, also in Safari's engine (${version})`,
	);
}

/** Records a solve and a shuffle to VIDEO_DIR as WebM. */
async function recordClip(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		recordVideo: { dir: VIDEO_DIR as string, size: PHONE },
	});
	const page = await context.newPage();
	const board = page.getByLabel("Tablero");
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await board.getByRole("button").first().waitFor();
	await sleep(500);
	for (const word of yellow.words) {
		await board.getByRole("button", { name: word, exact: true }).click();
		await sleep(250);
	}
	await page.getByRole("button", { name: "Enviar" }).click();
	await page.getByText(yellow.category, { exact: true }).first().waitFor();
	await sleep(900);
	await page.getByRole("button", { name: "Mezclar" }).click();
	await sleep(1200);
	const video = page.video();
	await context.close();
	console.log(`✔ clip recorded at ${await video?.path()}`);
}
