// Where the focus is, and what a screen reader says.

import type { Locator, Page } from "playwright";
import { expect, sleep } from "./basics.ts";

/** Init script: records into `window.heard` what a screen reader reads out by itself, which is whatever appears in a live region that it can reach. */
export function recordHeard() {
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
export function heardNow(page: Page): Promise<string[]> {
	return page.evaluate(() =>
		(window as unknown as { heard: string[] }).heard.splice(0),
	);
}

/** Exactly these texts are read out, each once, and nothing else. */
export async function expectHeard(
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

export async function untilFocusOn(locator: Locator, when: string) {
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
export function ringNow(page: Page, color = "var(--focus)"): Promise<string> {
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
