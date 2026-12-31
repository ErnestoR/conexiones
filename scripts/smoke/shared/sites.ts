// Other builds of the site, and the one with invented puzzles (`openKidsSite`), whose screenshots spoil nothing.

import { spawnSync } from "node:child_process";
import { cp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import type { Browser, Locator, Page } from "playwright";
import { type PuzzleFile, puzzleSchema } from "../../../src/data/puzzleFile.ts";
import {
	filenameForId,
	isKids,
	type Puzzle,
} from "../../../src/data/schema.ts";
import { dayName } from "../../../src/game/calendar.ts";
import { dateOf } from "../../../src/game/daily.ts";
import { pictogramPuzzle, testPuzzle } from "../../../src/game/fixtures.ts";
import { HASHED_FOLDER } from "../../../src/offline/releases.ts";
import { BASE, type PagesServer, servePages } from "../../pages-server.ts";
import {
	expect,
	JOURNEY_LIMIT_MS,
	PHONE,
	PORT,
	ROOT,
	watched,
} from "./basics.ts";
import { everyPlayable, lastDay, noonOf } from "./puzzles.ts";

/** What a build of the site is made from. */
const APP_PATHS = [
	"src",
	"public",
	"scripts",
	"puzzles",
	"package.json",
	"tsconfig.json",
	"vite.config.ts",
];
/** The day the kids journeys play on: the invented puzzles before it are open, and the one after it is locked. */
export const KIDS_TODAY = "2026-12-06";
/** When the invented ordinary puzzles of that site are open: later than any day the journeys visit. */
export const ORDINARY_DAY = lastDay + 500;
let kidsSite: Promise<KidsSite> | undefined;

/**
 * A build of the site for real, in `dist/<name>`, from a copy of the repo that
 * `change` has changed. Returns its folder.
 */
export async function buildSite(
	name: string,
	change: (copy: string) => Promise<void>,
): Promise<string> {
	const repo = join(import.meta.dirname, "../../..");
	// Inside the repo, so that it finds node_modules.
	const copy = join(repo, "dist", name);
	await rm(copy, { recursive: true, force: true });
	for (const path of APP_PATHS)
		await cp(join(repo, path), join(copy, path), { recursive: true });
	await change(copy);
	const { scripts } = JSON.parse(
		await readFile(join(copy, "package.json"), "utf8"),
	);
	const bin = join(repo, "node_modules", ".bin");
	const result = spawnSync(scripts.build, {
		cwd: copy,
		shell: true,
		encoding: "utf8",
		// Nothing else can stop it: this waits without letting a timer run.
		timeout: JOURNEY_LIMIT_MS / 2,
		env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` },
	});
	expect(
		result.status === 0,
		`the ${name} site should build: ${result.error ?? result.stderr}`,
	);
	return join(copy, "dist", "client");
}

export function writePuzzle(copy: string, added: PuzzleFile): Promise<void> {
	return writeFile(
		join(copy, "puzzles", filenameForId(added.id)),
		JSON.stringify(added),
	);
}

/** The same site with other names for the scripts and for a month, as an earlier deploy had them. */
export async function earlierSite(month: string): Promise<string> {
	const site = join(ROOT, "..", `earlier-${PORT}`);
	await rm(site, { recursive: true, force: true });
	await cp(ROOT, site, { recursive: true });
	const assets = await readdir(join(site, HASHED_FOLDER));
	const renamed = assets
		.filter((name) => name.startsWith("index-") || name.startsWith(month))
		.map((name): [string, string] => [
			name,
			name.replace(/-[\w-]{8}\.(\w+)$/, "-earlier0.$1"),
		]);
	expect(renamed.length === 2, `two files to rename, got ${renamed}`);
	for (const [from, to] of renamed)
		await rename(
			join(site, HASHED_FOLDER, from),
			join(site, HASHED_FOLDER, to),
		);
	for (const name of await readdir(site, { recursive: true })) {
		if (!/\.(html|js|json)$/.test(name)) continue;
		const text = await readFile(join(site, name), "utf8");
		const other = renamed.reduce(
			(t, [from, to]) => t.replaceAll(from, to),
			text,
		);
		if (other !== text) await writeFile(join(site, name), other);
	}
	return site;
}

interface KidsSite {
	pages: PagesServer;
	words: Puzzle;
	pictures: Puzzle;
	/** The one of KIDS_TODAY. */
	themed: Puzzle;
	locked: Puzzle;
	all: Puzzle[];
	/** Two ordinary ones, open long after every other puzzle. */
	ordinary: { words: Puzzle; pictures: Puzzle };
}

/** The site with four invented kids puzzles in the place of the real ones: words, pictograms, a day without any, a themed one, and one more day. And two ordinary ones, to show what no real puzzle may. */
export function openKidsSite(): Promise<KidsSite> {
	const build = async (): Promise<KidsSite> => {
		const first = Math.max(...everyPlayable.map(({ id }) => id)) + 1;
		const kids = { audience: "kids", difficulty: "easy" };
		const all = [
			{ ...testPuzzle, ...kids, date: "2026-12-03" },
			{ ...pictogramPuzzle, ...kids, date: "2026-12-04" },
			{ ...testPuzzle, ...kids, date: KIDS_TODAY, theme: "navidad" },
			{ ...pictogramPuzzle, ...kids, date: "2026-12-07" },
		].map((p, i) => puzzleSchema.parse({ ...p, id: first + i }));
		const ordinary = {
			words: puzzleSchema.parse({
				...testPuzzle,
				id: first + all.length,
				date: dateOf(ORDINARY_DAY - 1),
			}),
			pictures: puzzleSchema.parse({
				...pictogramPuzzle,
				id: first + all.length + 1,
				date: dateOf(ORDINARY_DAY),
			}),
		};
		// Two parts use it, and they can run side by side on different ports.
		const site = await buildSite(`kids-${PORT}`, async (copy) => {
			for (const { id } of everyPlayable.filter(isKids))
				await rm(join(copy, "puzzles", filenameForId(id)));
			for (const p of [...all, ordinary.words, ordinary.pictures])
				await writePuzzle(copy, p);
		});
		const [words, pictures, themed, locked] = all as [
			PuzzleFile,
			PuzzleFile,
			PuzzleFile,
			PuzzleFile,
		];
		const pages = await servePages(site, 0);
		return { pages, words, pictures, themed, locked, all, ordinary };
	};
	kidsSite ??= build();
	return kidsSite;
}

/** A page of the kids site at noon of a day, with these entries saved before it opens. */
export async function kidsPage(
	browser: Browser,
	day: number,
	{ width = PHONE.width, dark = false, saved = [] as [string, string][] } = {},
): Promise<{ page: Page; open: (path: string) => Promise<void> }> {
	const { pages } = await openKidsSite();
	const context = await browser.newContext({
		viewport: { width, height: PHONE.height },
		deviceScaleFactor: 2,
		reducedMotion: "reduce",
		colorScheme: dark ? "dark" : "light",
		permissions: ["clipboard-read", "clipboard-write"],
	});
	await context.addInitScript((entries) => {
		for (const [key, value] of entries)
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
	}, saved);
	const page = watched(await context.newPage());
	await page.clock.setFixedTime(noonOf(day));
	return {
		page,
		open: async (path) => {
			await page.goto(`${pages.origin}${BASE}${path}`);
		},
	};
}

export function kidsIcon(page: Page): Locator {
	return page
		.getByRole("banner")
		.getByRole("link", { name: "Niños", exact: true });
}

export function kidsHeading(page: Page, p: Puzzle, today = false): Locator {
	return page.getByRole("heading", {
		name: `Rompecabezas ${today ? "de hoy" : `del ${dayName(p.date)}`}`,
		exact: true,
	});
}

/** In the kids section every link but the title stays in it, the icon is marked, and no difficulty shows. */
export async function expectInKids(page: Page, where: string) {
	await page
		.getByRole("navigation", { name: "Principal" })
		.getByRole("link", { name: "Días" })
		.waitFor();
	const links = await page
		.locator("a[href]")
		.evaluateAll((all) =>
			all.map((a) => `${a.textContent}: ${a.getAttribute("href")}`),
		);
	const out = links.filter((link) => !/: \/conexiones\/ninos(\/|$)/.test(link));
	expect(
		out.join() === `Conexiones: ${BASE}/`,
		`only the title should lead out of the kids section ${where}, got ${out.join(", ")}`,
	);
	expect(
		(await kidsIcon(page).getAttribute("aria-current")) === "page",
		`the icon should be marked ${where}`,
	);
	expect(
		(await page
			.getByRole("img", { name: /^(Dificultad: |Pictogramas$)/ })
			.count()) === 0,
		`no difficulty should show ${where}`,
	);
}
