import { join } from "node:path";
import type { Browser, Page } from "playwright";
import { DEMOS } from "../../src/data/demos.ts";
import { isKids, type Puzzle } from "../../src/data/schema.ts";
import { BASE } from "../pages-server.ts";
import {
	EVIDENCE_DIR,
	expect,
	finishAnimations,
	ORIGIN,
	PHONE,
	ROOT,
	settle,
	until,
	untilCount,
	watched,
} from "./shared/basics.ts";
import {
	expectSounds,
	mistakeDots,
	pressed,
	recordAudio,
	winUntilConfetti,
} from "./shared/game.ts";
import {
	helpButton,
	tutorial,
	tutorialButton,
	untilTutorialCloses,
} from "./shared/menu-and-tutorial.ts";
import {
	everyPlayable,
	green,
	lastDay,
	noonOf,
	other,
	pathOf,
	pictogram,
	puzzle,
	savedGame,
	yellow,
} from "./shared/puzzles.ts";
import {
	newVisitor,
	phoneOn,
	setVisibility,
	untilOffline,
} from "./shared/visitors.ts";

/** What `pnpm smoke tutorial` runs, in this order. */
export const JOURNEYS = [
	tutorialPlaysJourney,
	tutorialOnceJourney,
	tutorialMidGameJourney,
	tutorialOverEndJourney,
	tutorialByHandJourney,
	tutorialLayoutJourney,
	tutorialOfflineJourney,
];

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
