// The board, its tips, its sound and the end of a game.

import type { Browser, Locator, Page } from "playwright";
import {
	BOUNCE_TOTAL_MS,
	LOSS_END_SCREEN_MS,
	MOTION,
	TIP_GUARD_MS,
} from "../../../src/components/motion.ts";
import {
	type Group,
	type Puzzle,
	pictogramLabels,
} from "../../../src/data/schema.ts";
import { tipPair } from "../../../src/game/tips.ts";
import { BASE } from "../../pages-server.ts";
import {
	expect,
	ORIGIN,
	PHONE,
	settle,
	sleep,
	until,
	untilCount,
	watched,
} from "./basics.ts";
import { lastDay, noonOf, pathOf, puzzle, savedGame } from "./puzzles.ts";

/** Much longer than any wait: an end screen that has not opened by then never will. */
export const FOR_EVER = 5 * LOSS_END_SCREEN_MS;

export function pressed(board: Locator): Locator {
	return board.getByRole("button", { pressed: true });
}

/** After this long a second tap surely counts: the page's ticks can come a little late. */
export const GUARD_OVER_MS = TIP_GUARD_MS + 200;

/** What the page has done with audio since it loaded. Nobody hears a test browser (`openBrowser`), so the journeys assert on this. */
interface AudioLog {
	/** Per `AudioContext`: the event being handled when it was opened. */
	opened: string[];
	/** Per sound played: the state of its context. */
	played: string[];
	contexts: AudioContext[];
}
export type AudioWindow = Window & { audioLog: AudioLog };

/** Init script: records into `window.audioLog` while the real audio runs. */
export function recordAudio() {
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
export async function expectSounds(page: Page, expected: number, when: string) {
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
export function untilPlayed(page: Page): Promise<void> {
	return until(
		page,
		() => (window as unknown as AudioWindow).audioLog.played.length > 0,
		"the win sound to play",
	);
}

/** Submits every group of `p`, in order, as fast as the board allows. */
export async function solveAll(page: Page, p: Puzzle) {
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

/** The button that opens the end screen of a finished game. */
export function endButton(page: Page): Locator {
	return page.getByRole("button", { name: "Ver resultado", exact: true });
}

interface Loss {
	page: Page;
	/** Lets the reveal play out: all four groups in their bars, and the wait begins. */
	reveal: () => Promise<void>;
	close: () => Promise<void>;
}

/** Loses `p` and stops the clock at that moment: three wrong guesses are saved, the fourth is played. */
export async function lose(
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

export async function expectRevealed(page: Page, p: Puzzle) {
	const board = page.getByLabel("Tablero");
	await untilCount(board.locator("> div"), 4, "the revealed groups");
	await untilCount(board.getByRole("button"), 0, "the tiles left");
	for (const { category } of p.groups)
		await board.getByText(category, { exact: true }).waitFor();
}

/** Games played, as kept on the device. */
export function gamesPlayed(page: Page): Promise<number> {
	return page.evaluate(
		() => JSON.parse(localStorage.getItem("conexiones:stats") ?? "{}").played,
	);
}

export function tipButton(page: Page): Locator {
	return page.getByRole("button", { name: /^Pista,/ });
}

export function tipItems(page: Page): Locator {
	return page.getByRole("list", { name: "Pistas" }).getByRole("listitem");
}

/** Asks for a tip, and waits until the buttons under the board work again: a test is quicker than any player. */
export async function takeTip(page: Page) {
	await tipButton(page).click();
	await sleep(GUARD_OVER_MS);
}

/** Everything the page says about tips: how many are left, on the button's face and in its name, and the ones in sight. */
export async function expectTips(page: Page, left: number, texts: RegExp[]) {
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

export function clueText(group: Group): RegExp {
	return new RegExp(`^${literally(group.clue)}$`);
}

export function categoryText(group: Group): RegExp {
	return new RegExp(`^Busca el grupo «${literally(group.category)}»\\.$`);
}

/** The pair names its two entries for screen readers only. */
export function pairText(p: Puzzle, group: Group): RegExp {
	const labels = pictogramLabels(p);
	const names = tipPair(p, group).map((word) => labels?.[word] ?? word);
	const text = labels
		? "Los dos pictogramas marcados van juntos"
		: "Las dos palabras marcadas van juntas";
	return new RegExp(`^${text}: ${literally(names.join(", "))}\\.$`);
}

export async function solveGroup(page: Page, p: Puzzle, group: Group) {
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

export function mistakeDots(page: Page, left: number): Locator {
	return page.getByRole("img", { name: `${left} de 4`, exact: true });
}

/** Wins and stops the clock at the confetti, before the end screen. */
export async function winUntilConfetti(browser: Browser): Promise<Page> {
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

export function endHeading(page: Page): Locator {
	return page.locator("dialog h2#end-title");
}
