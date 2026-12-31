import type { Browser, Page } from "playwright";
import {
	BOUNCE_TOTAL_MS,
	LOSS_END_SCREEN_MS,
	MOTION,
} from "../../src/components/motion.ts";
import {
	ARCHIVE_FILTERS,
	type ArchiveFilter,
	FILTER_SLUGS,
	TIER_NAMES,
} from "../../src/data/schema.ts";
import { type Month, monthName, monthOf } from "../../src/game/calendar.ts";
import { BASE } from "../pages-server.ts";
import {
	boxOf,
	expect,
	finishAnimations,
	ORIGIN,
	PHONE,
	settle,
	snap,
	until,
	untilCount,
} from "./shared/basics.ts";
import {
	archiveList,
	archiveOf,
	chipFor,
	expectArchiveDays,
	expectMark,
	expectTheme,
	inMonth,
	markName,
} from "./shared/calendar-and-archive.ts";
import {
	type AudioWindow,
	expectSounds,
	pressed,
	recordAudio,
	untilPlayed,
} from "./shared/game.ts";
import {
	blue,
	dates,
	everyPlayable,
	green,
	lastDay,
	listedUnder,
	missingId,
	noonOf,
	other,
	pathOf,
	playable,
	purple,
	puzzle,
	savedGame,
	yellow,
} from "./shared/puzzles.ts";

/** What `pnpm smoke play` runs, in this order. */
export const JOURNEYS = [mainJourneys, wordFitJourney];

/** Holds every running animation (moves, shakes, CSS transitions) at `ms` so a screenshot can look at it. */
async function holdAnimationsAt(page: Page, ms: number): Promise<void> {
	await page.evaluate((at) => {
		for (const animation of document.getAnimations()) {
			animation.pause();
			animation.currentTime = at;
		}
	}, ms);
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
