import type { Browser, Page } from "playwright";
import { LOSS_END_SCREEN_MS, MOTION } from "../../src/components/motion.ts";
import type { Puzzle } from "../../src/data/schema.ts";
import { dayOf } from "../../src/game/daily.ts";
import { expect, PHONE, settle, sleep } from "./shared/basics.ts";
import { daySwitch } from "./shared/calendar-and-archive.ts";
import {
	endButton,
	expectRevealed,
	FOR_EVER,
	gamesPlayed,
	lose,
} from "./shared/game.ts";
import { helpButton, tutorial } from "./shared/menu-and-tutorial.ts";
import {
	pictogram,
	playable,
	puzzle,
	puzzlesFor,
	typeName,
} from "./shared/puzzles.ts";
import { comeBack } from "./shared/visitors.ts";

/** What `pnpm smoke loss` runs, in this order. */
export const JOURNEYS = [
	lossJourney,
	lossInterruptedJourney,
	lossRestoredJourney,
];

/** Phones on which a lost board, its groups and `Ver resultado`, has to be in view whole: some with the browser's bars open. */
const LOSS_SCREENS = [
	{ width: 320, height: 568 },
	{ width: 375, height: 548 },
	{ width: 390, height: 664 },
	PHONE,
	{ width: 430, height: 740 },
];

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
