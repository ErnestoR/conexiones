// The menu, what opens from it, and the tutorial.

import type { Locator, Page } from "playwright";
import { expect, sleep, until, untilCount } from "./basics.ts";
import { untilFocusOn } from "./focus.ts";

/** The last button of the top bar. */
export function menuButton(page: Page): Locator {
	return page
		.getByRole("banner")
		.getByRole("button", { name: "Menú", exact: true });
}

export function menu(page: Page): Locator {
	return page.getByRole("menu", { name: "Menú", exact: true });
}

/** Opens the menu, once the page works: its button is there before that. */
export async function openMenu(page: Page): Promise<Locator> {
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
export function soundItem(page: Page): Locator {
	return menu(page).getByRole("menuitemcheckbox", {
		name: "Sonido al ganar",
		exact: true,
	});
}

/** `Claro`, `Oscuro` or `Sistema`, in the open menu. */
export function lookItem(page: Page, name: string): Locator {
	return menu(page).getByRole("menuitemradio", { name, exact: true });
}

/** One tap on the sound's item, from a closed menu to a closed menu. */
export async function tapSound(page: Page) {
	await openMenu(page);
	await soundItem(page).click();
	await page.keyboard.press("Escape");
	await untilCount(menu(page), 0, "the menu");
}

export function helpButton(page: Page): Locator {
	return page.getByRole("button", { name: "¿Cómo se juega?", exact: true });
}

/** The tutorial, on its demo or on the written rules. */
export function tutorial(page: Page): Locator {
	return page.getByRole("dialog", {
		name: /^(¿Cómo se juega\?|Las reglas)$/,
	});
}

/** One of the tutorial's own buttons; its board has some of the game's. */
export function tutorialButton(page: Page, name: string): Locator {
	return tutorial(page).getByRole("button", { name, exact: true });
}

/** Closed, and out of the page too: the browser tells the page of it in the next frame. */
export function untilTutorialCloses(page: Page): Promise<void> {
	return untilCount(
		page.locator("dialog:not([aria-labelledby='end-title'])"),
		0,
		"the tutorial",
	);
}

export async function openRules(page: Page) {
	await helpButton(page).click();
	await tutorialButton(page, "Reglas").click();
}

/** The question before the progress is erased, from the menu. */
export async function openErase(page: Page): Promise<Locator> {
	await openMenu(page);
	await menu(page).getByRole("menuitem", { name: "Borrar progreso" }).click();
	const question = page.getByRole("alertdialog", {
		name: "¿Borrar tu progreso?",
	});
	await question.waitFor();
	return question;
}

/** `Contar este dispositivo`, on the page about privacy. */
export function countSwitch(page: Page): Locator {
	return page.getByRole("switch", { name: "Contar este dispositivo" });
}

/** The switch says whether the device counts, and that is what is kept. */
export async function expectSwitch(page: Page, on: boolean, when: string) {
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

/** The question has the focus on `Cancelar`, wherever that is, and starts with its title. */
export async function expectAtTop(page: Page, when: string) {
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
