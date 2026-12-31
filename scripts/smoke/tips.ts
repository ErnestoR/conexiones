import { join } from "node:path";
import type { Browser, Locator, Page } from "playwright";
import { TIP_GUARD_MS } from "../../src/components/motion.ts";
import {
	type Group,
	type Puzzle,
	pictogramLabels,
} from "../../src/data/schema.ts";
import { tipPair } from "../../src/game/tips.ts";
import { BASE } from "../pages-server.ts";
import {
	boxOf,
	EVIDENCE_DIR,
	expect,
	ORIGIN,
	PHONE,
	settle,
	sleep,
	untilCount,
	watched,
} from "./shared/basics.ts";
import { archiveOf } from "./shared/calendar-and-archive.ts";
import { untilFocusOn } from "./shared/focus.ts";
import {
	categoryText,
	clueText,
	endButton,
	expectTips,
	GUARD_OVER_MS,
	mistakeDots,
	pairText,
	pressed,
	solveGroup,
	takeTip,
	tipButton,
	tipItems,
} from "./shared/game.ts";
import {
	ARCHIVE_STATES,
	blue,
	green,
	lastDay,
	noonOf,
	other,
	pictogram,
	playable,
	purple,
	puzzle,
	savedGame,
	yellow,
} from "./shared/puzzles.ts";

/** What `pnpm smoke tips` runs, in this order. */
export const JOURNEYS = [
	tipsJourney,
	frozenTipJourney,
	tipThenButtonJourney,
	tipsAcrossGroupsJourney,
	oldSaveTipJourney,
	tipLayoutJourney,
];

/** The tiles a tip marks. */
function markedTiles(page: Page): Locator {
	return page.getByLabel("Tablero").locator("[data-word]:has([data-tip-mark])");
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
