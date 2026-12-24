// End-to-end smoke test against the production build, served the way GitHub
// Pages serves it: files under /conexiones/, 404.html for unknown paths.
// Usage: pnpm build && pnpm smoke   (needs `pnpm exec playwright install chromium-headless-shell` once)
// Screenshots land in EVIDENCE_DIR (default .context/tmp). Set VIDEO_DIR to also
// record a short clip of a solve and a shuffle as WebM.
import { mkdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { type Browser, chromium, type Locator, type Page } from "playwright";
import { BOUNCE_TOTAL_MS, MOTION } from "../src/components/motion.ts";
import {
	playableRotation,
	ROTATION_FILE,
	rotationSchema,
} from "../src/data/rotation.ts";
import {
	ARCHIVE_FILTERS,
	type ArchiveFilter,
	DIFFICULTY_TIERS,
	type DifficultyTier,
	FILTER_SLUGS,
	type PictogramPuzzle,
	type Puzzle,
	pictogramLabels,
	playablePuzzles,
	puzzleSchema,
	TIER_NAMES,
} from "../src/data/schema.ts";
import { dailyPuzzleId, dateOf, dayOf } from "../src/game/daily.ts";
import { PUZZLES_DIR, puzzleFileNames } from "./puzzle-files.ts";

const BASE = "/conexiones";
const ROOT = join(import.meta.dirname, "..", "dist", "client");
const PORT = Number(process.env.PORT ?? 4173);
const ORIGIN = `http://localhost:${PORT}`;
const EVIDENCE_DIR =
	process.env.EVIDENCE_DIR ??
	join(import.meta.dirname, "..", ".context", "tmp");
const VIDEO_DIR = process.env.VIDEO_DIR;
const PHONE = { width: 390, height: 844 };

const MIME: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript",
	".css": "text/css",
	".svg": "image/svg+xml",
	".json": "application/json",
	".png": "image/png",
};

async function fileAt(path: string): Promise<Buffer | null> {
	const full = normalize(join(ROOT, path));
	if (!full.startsWith(ROOT)) return null;
	try {
		return (await stat(full)).isFile() ? await readFile(full) : null;
	} catch {
		return null;
	}
}

const server = createServer(async (req, res) => {
	const url = new URL(req.url ?? "/", ORIGIN);
	const forceFallback = url.searchParams.has("spa");
	if (url.pathname !== BASE && !url.pathname.startsWith(`${BASE}/`)) {
		res.writeHead(404).end("outside base path");
		return;
	}
	const rel = decodeURIComponent(url.pathname.slice(BASE.length)) || "/";
	const candidates = rel.endsWith("/")
		? [`${rel}index.html`]
		: [rel, `${rel}/index.html`, `${rel}.html`];
	for (const candidate of forceFallback ? [] : candidates) {
		const body = await fileAt(candidate);
		if (body) {
			res
				.writeHead(200, {
					"content-type":
						MIME[extname(candidate)] ?? "application/octet-stream",
				})
				.end(body);
			return;
		}
	}
	const fallback = await fileAt("/404.html");
	res
		.writeHead(404, { "content-type": MIME[".html"] })
		.end(fallback ?? "missing 404.html");
});

function expect(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(`✖ ${message}`);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls the page until `predicate` holds. Works while the page's fake clock is paused. */
async function until(
	page: Page,
	predicate: () => boolean,
	what: string,
): Promise<void> {
	for (let i = 0; i < 100; i++) {
		if (await page.evaluate(predicate)) return;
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

if (!(await fileAt("/index.html"))) {
	console.error("✖ dist/client/index.html missing. Run `pnpm build` first.");
	process.exit(1);
}
await mkdir(EVIDENCE_DIR, { recursive: true });
if (VIDEO_DIR) await mkdir(VIDEO_DIR, { recursive: true });

// Same selection rule as the app: placeholders (900-999) only while no real puzzle exists.
const allPuzzles = await Promise.all(
	puzzleFileNames().map(async (name) =>
		puzzleSchema.parse(
			JSON.parse(await readFile(join(PUZZLES_DIR, name), "utf8")),
		),
	),
);
const playable = playablePuzzles(allPuzzles);
const rotation = playableRotation(
	rotationSchema.parse(
		JSON.parse(await readFile(join(PUZZLES_DIR, ROTATION_FILE), "utf8")),
	),
	playable.map((p) => p.id),
);
/** The puzzles that have a day; a new one gets its first when it is deployed. */
const scheduled = rotation.entries.flatMap((entry) => entry.puzzles);
const noonOf = (day: number) => new Date(`${dateOf(day)}T12:00`);
/** The first day that shows a puzzle. */
function dayShowing(id: number): number {
	const { from } = rotation.entries.find((entry) =>
		entry.puzzles.includes(id),
	) as { from: string };
	let day = dayOf(from);
	while (dailyPuzzleId(rotation, day) !== id) day += 1;
	return day;
}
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
console.log(
	`Using puzzle #${puzzle.id} (${playable.length} playable of ${allPuzzles.length} files; ${DIFFICULTY_TIERS.map(
		(t) => `${t}: ${byTier[t].map((p) => p.id).join(",") || "none"}`,
	).join(", ")})`,
);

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

/** What an archive row reads in each state. */
const ARCHIVE_STATES = {
	none: "Sin jugar",
	playing: "En curso",
	won: "Resuelto",
	lost: "Fallido",
} as const;
type ArchiveState = keyof typeof ARCHIVE_STATES;

await new Promise<void>((resolve) => server.listen(PORT, resolve));
const browser = await chromium.launch();
try {
	await mainJourneys(browser);
	await tierHeaderShots(browser);
	await pictogramJourneys(browser);
	await dailyRotationJourney(browser);
	await archiveLayoutJourney(browser);
	await replacedPuzzleJourney(browser);
	await reducedMotionJourney(browser);
	if (VIDEO_DIR) await recordClip(browser);
	console.log("✔ smoke passed");
} finally {
	await browser.close();
	server.close();
}

async function mainJourneys(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		deviceScaleFactor: 2,
		// Headless Chromium has no Web Share API, so Compartir takes the clipboard path.
		permissions: ["clipboard-read", "clipboard-write"],
	});
	const page = await context.newPage();
	// A controllable clock: time flows normally until a capture pauses it, which
	// freezes the game's timers (not the browser's animations) so a move or a
	// shake can be photographed halfway through.
	await page.clock.install();
	// Every valid route is prerendered, so 404.html (the SPA shell rendered for `/`)
	// only serves unknown URLs. Hydrating that shell at another URL makes React log a
	// recoverable hydration mismatch (#418) before it re-renders on the client. That one
	// error is tolerated while `expectFallback` is on; anything else fails the run.
	let expectFallback = false;
	page.on("pageerror", (error) => {
		if (expectFallback && /Minified React error #418/.test(error.message))
			return;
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
		return page.clock.pauseAt(Date.now() + ahead);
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
	expectFallback = true;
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
	expectFallback = false;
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
	await page.goto(`${ORIGIN}${BASE}/archivo`);
	await page
		.getByRole("link", {
			// No whitespace precedes the inline `Hoy` badge, so end on the id's last digit.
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
	await pauseClock();
	await enviar.click();
	// Past the bounce and the collapse, then let the confetti draw a few frames.
	await page.clock.runFor(BOUNCE_TOTAL_MS + MOTION.move + MOTION.merge + 10);
	await page.getByText(purple.category, { exact: true }).first().waitFor();
	await until(
		page,
		() => document.querySelector("[data-confetti]") !== null,
		"the confetti to appear",
	);
	await page.clock.runFor(450);
	expect(
		(await page.getByRole("dialog").count()) === 0,
		"the end screen should wait for the confetti",
	);
	const win = await snap(page, "win-confetti.png", "screen");
	await page.clock.resume();
	await page
		.getByRole("dialog")
		.getByRole("heading", { name: "¡Excelente!" })
		.waitFor();
	const dialog = page.getByRole("dialog");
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
	// The toast ignores pointer events, so hit testing cannot see it: compare the layers instead.
	expect(
		await page.evaluate(() => {
			const layer = (el: Element | null) =>
				el ? Number(getComputedStyle(el).zIndex) : Number.NaN;
			return (
				layer(document.querySelector('[aria-live="assertive"]')) >
				layer(document.querySelector('[role="dialog"]')?.parentElement ?? null)
			);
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
	console.log(`✔ win celebrates before the end screen (${win})`);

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
	await page
		.getByRole("dialog")
		.getByRole("heading", { name: "La próxima vez será" })
		.waitFor();
	expect(
		(await page.locator("[data-confetti]").count()) === 0,
		"a loss should not celebrate",
	);
	expect((await tiles.count()) === 0, "every group should be revealed");
	for (const group of groups)
		await page.getByText(group.category, { exact: true }).first().waitFor();
	console.log("✔ loss reveals every group without confetti");

	// Archive filter: chips drive ?dificultad=…, the list, the marks and Aleatorio follow it, and the URL survives a reload.
	await page.goto(`${ORIGIN}${BASE}/archivo`);
	const archiveRows = page
		.getByRole("list", { name: "Rompecabezas" })
		.getByRole("listitem");
	const filters = page.getByRole("group", { name: "Filtrar rompecabezas" });
	await archiveRows.first().waitFor();
	expect(
		(await archiveRows.count()) === playable.length,
		"Todos should list every playable puzzle",
	);
	await filters.getByRole("button", { name: "Todos", pressed: true }).waitFor();
	expect(
		(await filters.getByRole("button").allTextContents()).join(" ") ===
			"Todos Fácil Media Difícil Pictogramas",
		"the filter chips should read Todos, Fácil, Media, Difícil, Pictogramas",
	);
	for (const p of playable)
		await expectMark(
			page.getByRole("link", {
				name: new RegExp(`^Rompecabezas #${p.id}(?!\\d)`),
			}),
			p,
		);
	/** The list, the marks and the one pressed chip all match `filter`. */
	const expectFiltered = async (filter: ArchiveFilter, when: string) => {
		const expected = listedUnder[filter];
		// The prerendered list is unfiltered; the filter applies once the client hydrates.
		await untilCount(
			archiveRows,
			expected.length,
			`the ${filter} list ${when}`,
		);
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
	};
	let shot = "";
	for (const filter of ARCHIVE_FILTERS) {
		if (listedUnder[filter].length === 0) continue;
		await page.goto(`${ORIGIN}${BASE}/archivo`);
		await filters.getByRole("button", { name: chipFor(filter) }).click();
		await page.waitForURL(
			(url) => url.searchParams.get("dificultad") === FILTER_SLUGS[filter],
		);
		await expectFiltered(filter, "after a tap");
		await page.reload();
		await expectFiltered(filter, "after a reload");
		shot = await snap(page, "archive-filter.png", "screen");
		await page.getByRole("button", { name: "Aleatorio" }).click();
		await page.waitForURL(/\/rompecabezas\/\d+$/);
		const openedId = Number(page.url().split("/").pop());
		expect(
			listedUnder[filter].some((p) => p.id === openedId),
			`Aleatorio under ${filter} should open one of its puzzles, opened #${openedId}`,
		);
	}
	// A filter with no puzzles yet says so, and Aleatorio has nothing to pick.
	const emptyFilters = ARCHIVE_FILTERS.filter(
		(f) => listedUnder[f].length === 0,
	);
	for (const filter of emptyFilters) {
		await page.goto(
			`${ORIGIN}${BASE}/archivo?dificultad=${FILTER_SLUGS[filter]}`,
		);
		await page
			.getByText(
				filter === "pictogram"
					? "Todavía no hay rompecabezas de pictogramas."
					: `Todavía no hay rompecabezas de dificultad ${TIER_NAMES[filter]}.`,
				{ exact: true },
			)
			.waitFor();
		expect(
			await page.getByRole("button", { name: "Aleatorio" }).isDisabled(),
			`Aleatorio should be disabled when ${filter} is empty`,
		);
		console.log(`✔ archive explains an empty filter (${filter})`);
	}
	if (emptyFilters.length === 0)
		console.log("· every filter has puzzles; empty copy not exercised");
	// An unknown value means no filter.
	await page.goto(`${ORIGIN}${BASE}/archivo?dificultad=brutal`);
	await filters.getByRole("button", { name: "Todos", pressed: true }).waitFor();
	expect(
		(await archiveRows.count()) === playable.length,
		"an unknown dificultad value should list every puzzle",
	);
	console.log(
		`✔ archive filters by tier and by pictograms through the URL (${shot})`,
	);
	await context.close();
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
			glyph.faces.length > 0 &&
			glyph.faces.every((status) => status === "loaded"),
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

	if (suffix) return;
	// The archive marks pictogram puzzles, and only them, with the icon alone, and needs no font for it.
	const fonts: string[] = [];
	page.on("request", (request) => {
		if (request.resourceType() === "font") fonts.push(request.url());
	});
	await page.goto(`${ORIGIN}${BASE}/archivo`);
	const rows = page.getByRole("list", { name: "Rompecabezas" });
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
			.count()) === playable.filter((p) => p.tiles === "pictogram").length,
		"only pictogram puzzles should carry the icon",
	);
	await page.evaluate(() => document.fonts.ready);
	expect(
		fonts.length === 0,
		`the archive should load no font, got ${fonts.join(", ")}`,
	);
	console.log("✔ archive marks the pictogram puzzle with its icon, no font");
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
			JSON.stringify({ v: 1, order: p.words, guesses, recorded: true }),
		],
	];
}

/** Everything wrong with the archive's layout right now: text broken over two lines, parts outside their row or on top of each other, filter chips cut off or too small to tap. */
function archiveLayoutProblems(): string[] {
	const problems: string[] = [];
	const filters = document.querySelector("fieldset") as HTMLElement;
	// The list's width, not the fieldset's: a fieldset grows with chips that do not wrap.
	const area = (
		document.querySelector('ol[aria-label="Rompecabezas"]') as HTMLElement
	).getBoundingClientRect();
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
	for (const link of document.querySelectorAll<HTMLElement>(
		'ol[aria-label="Rompecabezas"] a',
	)) {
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

/** The home page and the archive's `Hoy` follow the schedule: each entry's first day, the day before it, and the turn after the last. */
async function dailyRotationJourney(browser: Browser) {
	const context = await browser.newContext({ viewport: PHONE });
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	const starts = rotation.entries.map((entry) => dayOf(entry.from));
	const wrap = (starts.at(-1) as number) + scheduled.length;
	const days = [...new Set([...starts, wrap].flatMap((d) => [d - 1, d]))];
	for (const day of days) {
		const id = dailyPuzzleId(rotation, day);
		await page.clock.setFixedTime(noonOf(day));
		await page.goto(`${ORIGIN}${BASE}/`);
		await page
			.getByRole("heading", {
				name: `Rompecabezas de hoy · #${id}`,
				exact: true,
			})
			.waitFor();
		await page.goto(`${ORIGIN}${BASE}/archivo`);
		const today = page.getByRole("link").filter({
			has: page.getByText("Hoy", { exact: true }),
			hasText: /Rompecabezas #/,
		});
		await today.waitFor();
		expect(
			new RegExp(`^Rompecabezas #${id}(?!\\d)`).test(
				(await today.textContent()) ?? "",
			),
			`the archive should mark #${id} as today's on ${dateOf(day)}`,
		);
	}
	console.log(
		`✔ the daily puzzle follows the rotation (${days.map((d) => `${dateOf(d)} #${dailyPuzzleId(rotation, d)}`).join(", ")})`,
	);
	await context.close();
}

/**
 * Nothing in the archive overflows, from a narrow phone to a desktop: the
 * filter chips, and the rows in every status, on every kind of puzzle, with and
 * without `Hoy`, with their own number and a three-digit one.
 */
async function archiveLayoutJourney(browser: Browser) {
	// One puzzle per kind of mark takes its turn as today's.
	const samples = [
		...new Map(
			playable
				.filter((p) => scheduled.includes(p.id))
				.map((p) => [markName(p), p]),
		).values(),
	];
	const states = Object.keys(ARCHIVE_STATES) as ArchiveState[];
	await Promise.all(
		states.map(async (state) => {
			const context = await browser.newContext({
				viewport: { width: 320, height: 700 },
				deviceScaleFactor: 2,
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
			const list = page.getByRole("list", { name: "Rompecabezas" });
			for (const sample of samples) {
				await page.clock.setFixedTime(noonOf(dayShowing(sample.id)));
				await page.goto(`${ORIGIN}${BASE}/archivo`);
				await list
					.getByRole("link", {
						name: new RegExp(`^Rompecabezas #${sample.id}(?!\\d)`),
					})
					.getByText("Hoy", { exact: true })
					.waitFor();
				expect(
					(await list
						.getByText(ARCHIVE_STATES[state], { exact: false })
						.count()) === playable.length,
					`every row should read ${ARCHIVE_STATES[state]}`,
				);
				for (const digits of ["own", "three"] as const) {
					if (digits === "three")
						await list.getByRole("link").evaluateAll((links) => {
							for (const link of links) {
								const number = link.firstElementChild?.firstElementChild;
								if (number) number.textContent = "Rompecabezas #888";
							}
						});
					for (const width of [320, 360, PHONE.width, 768, 1280]) {
						await page.setViewportSize({ width, height: 700 });
						const problems = await page.evaluate(archiveLayoutProblems);
						expect(
							problems.length === 0,
							`the archive should fit at ${width}px with #${sample.id} as today's, got:\n  ${problems.join("\n  ")}`,
						);
					}
				}
			}
			await context.close();
		}),
	);
	console.log(
		`✔ no archive row or filter chip overflows from 320px up (${states.length} states x ${samples.length} kinds of puzzle, with and without Hoy, three-digit numbers)`,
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
	await page.goto(`${ORIGIN}${BASE}/archivo`);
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
	for (const group of puzzle.groups) {
		for (const word of group.words)
			await board
				.getByRole("button", {
					name: pictogramLabels(puzzle)?.[word] ?? word,
					exact: true,
				})
				.click();
		await page.getByRole("button", { name: "Enviar" }).click();
	}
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
