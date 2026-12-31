// End-to-end smoke test against the production build, served the way GitHub
// Pages serves it: files under /conexiones/, 404.html for unknown paths.
// Usage: pnpm build && pnpm smoke [part ...]   (needs `pnpm exec playwright install chromium-headless-shell` once)
// `--list` prints the parts as JSON instead: CI runs each in a job of its own.
// Whatever fails is logged without spoilers, since CI logs are public.
// Screenshots land in EVIDENCE_DIR (default .context/tmp). Set VIDEO_DIR to also
// record a short clip of a solve and a shuffle as WebM.

import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Browser } from "playwright";
import { DIFFICULTY_TIERS } from "../src/data/schema.ts";
import { BASE, servePages } from "./pages-server.ts";
import { closeBrowsers, openContexts } from "./silent-browser.ts";
import { JOURNEYS as a11y } from "./smoke/a11y.ts";
import { JOURNEYS as changes } from "./smoke/changes.ts";
import { JOURNEYS as days } from "./smoke/days.ts";
import { JOURNEYS as errors } from "./smoke/errors.ts";
import { JOURNEYS as kids } from "./smoke/kids.ts";
import { JOURNEYS as looks } from "./smoke/looks.ts";
import { JOURNEYS as loss } from "./smoke/loss.ts";
import { JOURNEYS as menu } from "./smoke/menu.ts";
import { JOURNEYS as metrics } from "./smoke/metrics.ts";
import { JOURNEYS as months } from "./smoke/months.ts";
import { JOURNEYS as offline } from "./smoke/offline.ts";
import { JOURNEYS as play } from "./smoke/play.ts";
import {
	EVIDENCE_DIR,
	JOURNEY_LIMIT_MS,
	ORIGIN,
	PHONE,
	PORT,
	ROOT,
	sleep,
} from "./smoke/shared/basics.ts";
import {
	allPuzzles,
	byTier,
	everyPlayable,
	playable,
	puzzle,
	yellow,
} from "./smoke/shared/puzzles.ts";
import { browser, openChromium } from "./smoke/shared/visitors.ts";
import { JOURNEYS as sound } from "./smoke/sound.ts";
import { JOURNEYS as tips } from "./smoke/tips.ts";
import { JOURNEYS as tutorial } from "./smoke/tutorial.ts";
import { spoilerFilter } from "./spoilers.ts";
import { inTime, TimeLimitError, withTimeLimit } from "./time-limit.ts";

const VIDEO_DIR = process.env.VIDEO_DIR;

if (!existsSync(join(ROOT, "index.html"))) {
	console.error("✖ dist/client/index.html missing. Run `pnpm build` first.");
	process.exit(1);
}
await mkdir(EVIDENCE_DIR, { recursive: true });
if (VIDEO_DIR) await mkdir(VIDEO_DIR, { recursive: true });

/** The journeys by part. `pnpm smoke` runs them all; `pnpm smoke sound looks` only those, so parts can run side by side on different ports. */
const PARTS = {
	play,
	loss,
	looks,
	days,
	months,
	changes,
	kids,
	menu,
	sound,
	tips,
	tutorial,
	a11y,
	metrics,
	errors,
	offline,
};
const PART_NAMES = Object.keys(PARTS) as (keyof typeof PARTS)[];
const asked = process.argv.slice(2);
if (asked.includes("--list")) {
	console.log(JSON.stringify(PART_NAMES));
	process.exit();
}
const unknown = asked.filter((name) => !(name in PARTS));
if (unknown.length > 0) {
	console.error(
		`✖ no smoke part called ${unknown.join(", ")}; there are ${PART_NAMES.join(", ")}.`,
	);
	process.exit(1);
}
const parts = PART_NAMES.filter(
	(name) => asked.length === 0 || asked.includes(name),
);

console.log(
	`Using puzzle #${puzzle.id} (${playable.length} playable of ${allPuzzles.length} files; ${DIFFICULTY_TIERS.map(
		(t) => `${t}: ${byTier[t].map((p) => p.id).join(",") || "none"}`,
	).join(", ")})`,
);

await servePages(ROOT, PORT);
await openChromium();
console.log(
	`Chromium ${browser.version()}, ${new Date().toISOString()}, time zone ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
);
let running = "";
// An error on the page is thrown from its event, outside the journey.
process.on("uncaughtException", async (error) => {
	await reportFailure(error);
	process.exit(1);
});
try {
	for (const part of parts)
		for (const journey of PARTS[part]) {
			running = `${part}: ${journey.name}`;
			await withTimeLimit(JOURNEY_LIMIT_MS, journey(browser));
		}
	if (VIDEO_DIR) await recordClip(browser);
	console.log(
		parts.length === PART_NAMES.length
			? "✔ smoke passed"
			: `✔ smoke passed (only ${parts.join(", ")})`,
	);
} catch (error) {
	await reportFailure(error);
	process.exitCode = 1;
} finally {
	// Not longer: a browser that hangs does not close either.
	await inTime(closeBrowsers(), 10_000);
	// Takes the servers along, also the one of a journey that failed.
	process.exit();
}

/** Logs what every open page showed, as its accessibility tree, and then what failed, with the puzzles' texts replaced by their place in the file. */
async function reportFailure(error: unknown) {
	const MAX_LINES = 80;
	const pages = openContexts().flatMap((context) => context.pages());
	// A word that several puzzles share is named after the one on the screen.
	const open = pages.map((page) => Number(page.url().match(/\d+$/)?.[0]));
	const redact = spoilerFilter([
		...everyPlayable.filter((p) => open.includes(p.id)),
		...everyPlayable,
	]);
	for (const page of pages) {
		const tree = await page
			.locator("body")
			.ariaSnapshot({ timeout: 2000 })
			.catch(() => "(the page did not answer)");
		const lines = tree.split("\n");
		if (lines.length > MAX_LINES)
			lines.splice(MAX_LINES, Infinity, `(${lines.length - MAX_LINES} more)`);
		const { width, height } = page.viewportSize() ?? PHONE;
		console.error(
			redact(
				`\n${page.url()} at ${width}x${height} showed:\n${lines.join("\n")}`,
			),
		);
	}
	const what = error instanceof Error ? error.stack : String(error);
	console.error(redact(`\n✖ ${running} failed\n${what}`));
	if (error instanceof TimeLimitError)
		console.error(
			redact(`It was waiting here:\n${await error.place(closeBrowsers)}`),
		);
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
