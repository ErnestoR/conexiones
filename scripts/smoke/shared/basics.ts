// What every part of `pnpm smoke` needs: where the site is, `expect`, and the waits.

import { join } from "node:path";
import type { Locator, Page } from "playwright";
import { HOST } from "../../pages-server.ts";

export const ROOT = join(import.meta.dirname, "../../..", "dist", "client");
export const PORT = Number(process.env.PORT ?? 4173);
export const ORIGIN = `http://${HOST}:${PORT}`;
export const EVIDENCE_DIR =
	process.env.EVIDENCE_DIR ??
	join(import.meta.dirname, "../../..", ".context", "tmp");
export const PHONE = { width: 390, height: 844 };
/** For one journey. On GitHub the slowest take about a minute, and those that try every puzzle grow with them; the job ends after 10. */
export const JOURNEY_LIMIT_MS = 4 * 60_000;

export function expect(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(`✖ ${message}`);
}

export const sleep = (ms: number) =>
	new Promise((resolve) => setTimeout(resolve, ms));

/** Polls the page until `predicate` holds. Works while the page's fake clock is paused. */
export async function until(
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
export async function untilCount(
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

export async function finishAnimations(page: Page): Promise<void> {
	await page.evaluate(() => {
		for (const animation of document.getAnimations()) animation.finish();
	});
}

/** Phone-width screenshot cropped at the bottom of the controls, or the whole screen. */
export async function snap(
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

export async function boxOf(locator: Locator) {
	const box = await locator.boundingBox();
	expect(box, "element should be visible");
	return box;
}

/** Lets React run the effects of what is on the page, which start timers, before the paused clock moves on. */
export async function settle(page: Page): Promise<void> {
	await page.evaluate(async () => {
		for (let i = 0; i < 3; i++)
			await new Promise((resolve) => {
				const { port1, port2 } = new MessageChannel();
				port1.onmessage = resolve;
				port2.postMessage(null);
			});
	});
}

export function watched(page: Page): Page {
	page.on("pageerror", (error) => {
		throw error;
	});
	return page;
}
