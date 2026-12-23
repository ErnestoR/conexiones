// End-to-end smoke test against the production build, served the way GitHub
// Pages serves it: files under /conexiones/, 404.html for unknown paths.
// Usage: pnpm build && pnpm smoke   (needs `pnpm exec playwright install chromium-headless-shell` once)
// Screenshots land in EVIDENCE_DIR (default .context/tmp). Set VIDEO_DIR to also
// record a short clip of a solve and a shuffle as WebM.
import { mkdir, readdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { type Browser, chromium, type Locator, type Page } from "playwright";
import { BOUNCE_TOTAL_MS, MOTION } from "../src/components/motion.ts";
import { playablePuzzles, puzzleSchema } from "../src/data/schema.ts";

const BASE = "/conexiones";
const ROOT = join(import.meta.dirname, "..", "dist", "client");
const PUZZLES_DIR = join(import.meta.dirname, "..", "puzzles");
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
const puzzleFiles = (await readdir(PUZZLES_DIR))
	.filter((name) => name.endsWith(".json"))
	.sort();
const allPuzzles = await Promise.all(
	puzzleFiles.map(async (name) =>
		puzzleSchema.parse(
			JSON.parse(await readFile(join(PUZZLES_DIR, name), "utf8")),
		),
	),
);
const playable = playablePuzzles(allPuzzles);
const firstPlayable = playable[0];
expect(firstPlayable, "puzzles/ must contain at least one puzzle");
// Narrowed here so the journey functions below see a defined puzzle too.
const puzzle = firstPlayable;
const other = playable[1] ?? puzzle;
const missingId = Math.max(...allPuzzles.map((p) => p.id)) + 1;
const [yellow, green, blue, purple] = puzzle.groups;
console.log(
	`Using puzzle #${puzzle.id} (${playable.length} playable of ${allPuzzles.length} files)`,
);

await new Promise<void>((resolve) => server.listen(PORT, resolve));
const browser = await chromium.launch();
try {
	await mainJourneys(browser);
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
			`Conexiones #${puzzle.id}\n🟨🟨🟨🟨\n🟩🟩🟩🟦\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪\nhttps://ernestor.github.io/conexiones/`,
		`shared text should keep the emoji grid, got ${JSON.stringify(shared)}`,
	);
	console.log(
		`✔ end screen shows flat squares, share text keeps emoji (${endScreen})`,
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
