import { join } from "node:path";
import type { Browser, Page } from "playwright";
import {
	DIFFICULTY_TIERS,
	type PictogramPuzzle,
	type Puzzle,
} from "../../src/data/schema.ts";
import { THEMES, type ThemeId } from "../../src/data/themes.ts";
import { longDayName, monthOf } from "../../src/game/calendar.ts";
import { dayOf, isOpen } from "../../src/game/daily.ts";
import { BASE } from "../pages-server.ts";
import {
	boxOf,
	EVIDENCE_DIR,
	expect,
	ORIGIN,
	PHONE,
	snap,
	until,
} from "./shared/basics.ts";
import {
	archiveList,
	archiveOf,
	calendarLayoutProblems,
	expectMark,
	expectTheme,
	inMonth,
	markName,
} from "./shared/calendar-and-archive.ts";
import {
	ARCHIVE_STATES,
	type ArchiveState,
	byTier,
	listedUnder,
	noonOf,
	other,
	pictogram,
	playable,
	savedGame,
} from "./shared/puzzles.ts";

/** What `pnpm smoke looks` runs, in this order. */
export const JOURNEYS = [
	tierHeaderShots,
	pictogramJourneys,
	themeJourneys,
	archiveLayoutJourney,
	reducedMotionJourney,
];

const populatedTiers = DIFFICULTY_TIERS.filter((t) => byTier[t].length > 0);

/** One phone-width shot of the puzzle header per tier that has a puzzle, light and dark, in fresh contexts (no saved games). */
async function tierHeaderShots(browser: Browser) {
	for (const colorScheme of ["light", "dark"] as const) {
		const context = await browser.newContext({
			viewport: PHONE,
			deviceScaleFactor: 2,
			colorScheme,
		});
		const page = await context.newPage();
		page.on("pageerror", (error) => {
			throw error;
		});
		await tierHeaderShotsIn(page, colorScheme === "dark" ? "-dark" : "");
		await context.close();
	}
}

async function tierHeaderShotsIn(page: Page, suffix: string) {
	for (const tier of populatedTiers) {
		// The pictogram journey photographs its own header.
		const sample = byTier[tier].find((p) => p.tiles === "text");
		if (!sample) continue;
		await page.goto(`${ORIGIN}${BASE}/rompecabezas/${sample.id}`);
		await page
			.getByRole("heading", { name: `Rompecabezas #${sample.id}`, exact: true })
			.waitFor();
		await expectMark(page, sample);
		const firstTile = await boxOf(
			page.getByLabel("Tablero").getByRole("button").first(),
		);
		const path = join(EVIDENCE_DIR, `header-${tier}${suffix}.png`);
		await page.screenshot({
			path,
			clip: {
				x: 0,
				y: 0,
				width: PHONE.width,
				height: Math.ceil(firstTile.y + firstTile.height + 8),
			},
		});
		console.log(`✔ ${tier} header captured from #${sample.id} (${path})`);
	}
}

/** The pictogram special, played to the end in light and dark mode, plus its archive badge. */
async function pictogramJourneys(browser: Browser) {
	if (!pictogram) {
		console.log(
			"· puzzles/ has no pictogram puzzle; pictogram journeys not exercised",
		);
		return;
	}
	for (const colorScheme of ["light", "dark"] as const) {
		const context = await browser.newContext({
			viewport: PHONE,
			deviceScaleFactor: 2,
			colorScheme,
			permissions: ["clipboard-read", "clipboard-write"],
		});
		const page = await context.newPage();
		page.on("pageerror", (error) => {
			throw error;
		});
		await pictogramJourney(
			page,
			pictogram,
			colorScheme === "dark" ? "-dark" : "",
		);
		await context.close();
	}
	await pictogramArchive(browser, pictogram);
}

async function pictogramJourney(
	page: Page,
	special: PictogramPuzzle,
	suffix: string,
) {
	const { labels } = special;
	const nameOf = (glyph: string) => labels[glyph] ?? glyph;
	const board = page.getByLabel("Tablero");
	const tiles = board.getByRole("button");
	const tile = (glyph: string) =>
		board.getByRole("button", { name: nameOf(glyph), exact: true });
	const enviar = page.getByRole("button", { name: "Enviar" });
	const [yellow, green, blue, purple] = special.groups;

	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${special.id}`);
	await page
		.getByRole("heading", { name: `Rompecabezas #${special.id}`, exact: true })
		.waitFor();
	await page
		.getByText("Forma cuatro grupos de cuatro pictogramas.", { exact: true })
		.waitFor();
	const mark = await expectMark(page, special);
	expect(
		(await mark.innerText()).trim() === "Pictogramas",
		"the header should print Pictogramas where the tier's name goes",
	);
	expect(
		(await tiles.count()) === 16,
		"a pictogram board should show 16 tiles",
	);
	// Every tile is named by its label for assistive tech and shows only its glyph, large, in the pictogram font.
	await page.evaluate(() => document.fonts.ready);
	for (const glyph of special.words) {
		expect(
			(await tile(glyph).textContent()) === glyph,
			`the tile named ${nameOf(glyph)} should show only ${glyph}`,
		);
	}
	for (const label of Object.values(labels)) {
		expect(
			(await board.getByText(label, { exact: true }).count()) === 0,
			`"${label}" must not be visible while playing`,
		);
	}
	const glyph = await tiles
		.first()
		.locator("span")
		.evaluate((el) => {
			const style = getComputedStyle(el);
			const faces = [...document.fonts]
				.filter((face) => face.family.replace(/"/g, "") === "Noto Emoji")
				.map((face) => face.status);
			return {
				family: style.fontFamily,
				size: Number.parseFloat(style.fontSize),
				drawn: document.fonts.check(
					`${style.fontSize} "Noto Emoji"`,
					el.textContent ?? "",
				),
				faces,
			};
		});
	expect(
		glyph.family.startsWith('"Noto Emoji"'),
		`glyphs should ask for the pictogram font first, got ${glyph.family}`,
	);
	expect(
		glyph.drawn &&
			glyph.faces.includes("loaded") &&
			// The pictures of later months are in files that this page has no use for.
			glyph.faces.every(
				(status) => status === "loaded" || status === "unloaded",
			),
		`the pictogram font should be loaded, got ${JSON.stringify(glyph.faces)}`,
	);
	expect(glyph.size >= 28, `glyphs should be large, got ${glyph.size}px`);
	const boardShot = await snap(page, `pictogram-board${suffix}.png`, "board");

	// Solve the yellow group by tapping tiles by name; the bar shows the glyphs and reads the names.
	for (const entry of yellow.words) await tile(entry).click();
	await enviar.click();
	await page.getByText(yellow.category, { exact: true }).first().waitFor();
	await until(
		page,
		() => document.getAnimations().length === 0,
		"the solved bar to settle",
	);
	const bar = board.locator("> div").first();
	const shownGlyphs = await bar.locator('[aria-hidden="true"]').innerText();
	const barText = (await bar.textContent()) ?? "";
	for (const entry of yellow.words) {
		expect(
			shownGlyphs.includes(entry) && barText.includes(nameOf(entry)),
			`the solved bar should show ${entry} and read "${nameOf(entry)}"`,
		);
	}
	expect(
		(await tiles.count()) === 12,
		"the board should shrink to 12 glyphs after a solve",
	);
	const solvedShot = await snap(page, `pictogram-solved${suffix}.png`, "board");

	// Finish: the end screen pairs every glyph with its name, the share text says Pictogramas.
	for (const group of [green, blue, purple]) {
		for (const entry of group.words) await tile(entry).click();
		await enviar.click();
		await page.getByText(group.category, { exact: true }).first().waitFor();
	}
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("heading", { name: "¡Perfecto!" }).waitFor();
	expect(
		(await (await expectMark(dialog, special)).innerText()).trim() ===
			"Pictogramas",
		"the end screen should print Pictogramas beside the icon",
	);
	const explained = (
		await dialog
			.getByRole("list", { name: "Explicación de los grupos" })
			.innerText()
	).toLocaleLowerCase("es");
	for (const entry of special.words) {
		expect(
			explained.includes(entry) &&
				explained.includes(nameOf(entry).toLocaleLowerCase("es")),
			`the end screen should pair ${entry} with "${nameOf(entry)}"`,
		);
	}
	const endShot = await snap(page, `pictogram-end${suffix}.png`, "screen");
	await dialog.getByRole("button", { name: "Compartir" }).click();
	await page.getByText("Resultado copiado", { exact: true }).waitFor();
	const shared = await page.evaluate(() => navigator.clipboard.readText());
	expect(
		shared.startsWith(
			`Conexiones #${special.id} · Pictogramas\nDificultad: media\n🟨🟨🟨🟨\n`,
		),
		`shared text should start with the pictogram header, got ${JSON.stringify(shared)}`,
	);
	console.log(
		`✔ pictogram puzzle #${special.id} plays end to end${suffix ? " in dark mode" : ""} (${boardShot}, ${solvedShot}, ${endShot})`,
	);
}

/** On a first visit, when no font can be left over from another page. */
async function pictogramArchive(browser: Browser, special: PictogramPuzzle) {
	// The archive marks pictogram puzzles, and only them, with the icon alone, and needs no font for it.
	const context = await browser.newContext({ viewport: PHONE });
	const page = await context.newPage();
	const fonts: string[] = [];
	page.on("request", (request) => {
		if (request.resourceType() === "font") fonts.push(request.url());
	});
	await page.goto(archiveOf(special));
	const rows = archiveList(page);
	const row = rows.getByRole("link", {
		name: new RegExp(`^Rompecabezas #${special.id}(?!\\d)`),
	});
	expect(
		(await (await expectMark(row, special)).innerText()).trim() === "",
		"an archive row should show the icon without its name",
	);
	expect(
		(await rows
			.getByRole("img", { name: "Pictogramas", exact: true })
			.count()) ===
			inMonth(listedUnder.pictogram, monthOf(special.date)).length,
		"only pictogram puzzles should carry the icon",
	);
	await page.evaluate(() => document.fonts.ready);
	expect(
		fonts.length === 0,
		`the archive should load no font, got ${fonts.join(", ")}`,
	);
	console.log("✔ archive marks the pictogram puzzle with its icon, no font");
	await context.close();
}

/** Everything wrong with the archive's layout right now: text broken over two lines, a day's title that runs into the rows, parts outside their row or on top of each other, filter chips cut off or too small to tap. */
function archiveLayoutProblems(): string[] {
	const problems: string[] = [];
	const filters = document.querySelector("fieldset") as HTMLElement;
	const list = filters.parentElement as HTMLElement;
	// The section's width, not the fieldset's: a fieldset grows with chips that do not wrap.
	const area = list.getBoundingClientRect();
	const chips = [...filters.querySelectorAll("button")].map((el) => {
		const text = document.createRange();
		text.selectNodeContents(el);
		return {
			el,
			name: el.textContent,
			box: el.getBoundingClientRect(),
			text: text.getBoundingClientRect(),
			line: Number.parseFloat(getComputedStyle(el).lineHeight),
		};
	});
	if (chips.length !== 5)
		problems.push(`expected 5 filter chips, found ${chips.length}`);
	chips.forEach(({ el, name, box, text, line }, i) => {
		const report = (what: string) =>
			problems.push(`filter chip "${name}" ${what}`);
		if (text.height > line * 1.5) report("breaks over two lines");
		if (
			el.scrollWidth > el.clientWidth ||
			text.left < box.left ||
			text.right > box.right
		)
			report("cuts its text");
		if (box.left < area.left - 0.5 || box.right > area.right + 0.5)
			report("leaves the filter row");
		if (box.height < 40 || box.width < 40)
			report(`is small to tap: ${box.width} x ${box.height}`);
		for (const other of chips.slice(i + 1))
			if (
				box.right > other.box.left &&
				other.box.right > box.left &&
				box.bottom > other.box.top &&
				other.box.bottom > box.top
			)
				report(`runs into "${other.name}"`);
	});
	const fontSize = (el: Element) =>
		Number.parseFloat(getComputedStyle(el).fontSize);
	const heading = list.querySelector("h2") as HTMLElement;
	let above = filters.getBoundingClientRect().bottom;
	for (const title of list.querySelectorAll("h3")) {
		const report = (what: string) =>
			problems.push(`day title "${title.textContent}" ${what}`);
		const rows = title.nextElementSibling as HTMLElement;
		const text = document.createRange();
		text.selectNodeContents(title);
		const box = text.getBoundingClientRect();
		if (
			box.height >
			Number.parseFloat(getComputedStyle(title).lineHeight) * 1.5
		)
			report("breaks over two lines");
		if (box.left < area.left - 0.5 || box.right > area.right + 0.5)
			report("leaves the list");
		if (box.top < above) report("runs into what is above it");
		if (box.bottom > rows.getBoundingClientRect().top)
			report("runs into its rows");
		if (fontSize(title) >= fontSize(heading))
			report("is as large as the page's other headings");
		above = rows.getBoundingClientRect().bottom;
	}
	for (const link of list.querySelectorAll<HTMLElement>("ol a")) {
		const row = link.getBoundingClientRect();
		const style = getComputedStyle(link);
		const left = row.left + Number.parseFloat(style.paddingLeft);
		const right = row.right - Number.parseFloat(style.paddingRight);
		const status = link.lastElementChild as HTMLElement;
		const parts = [...(link.firstElementChild?.children ?? []), status].map(
			(el) => ({
				name:
					el.getAttribute("aria-label") ??
					(el.textContent as string).replace(/\s+/g, " "),
				box: el.getBoundingClientRect(),
				line: Number.parseFloat(getComputedStyle(el).lineHeight),
			}),
		);
		const report = (what: string) =>
			problems.push(`${parts[0]?.name} (${parts.at(-1)?.name}): ${what}`);
		if (parts.length < 3) report(`expected 3 parts, found ${parts.length}`);
		parts.forEach(({ name, box, line }, i) => {
			if (box.height > line * 1.5) report(`"${name}" breaks over two lines`);
			if (
				box.left < left - 0.5 ||
				box.right > right + 0.5 ||
				box.top < row.top ||
				box.bottom > row.bottom
			)
				report(`"${name}" leaves the row`);
			for (const other of parts.slice(i + 1))
				if (
					Math.min(box.right, other.box.right) + 4 >
						Math.max(box.left, other.box.left) &&
					Math.min(box.bottom, other.box.bottom) >
						Math.max(box.top, other.box.top)
				)
					report(`"${name}" runs into "${other.name}"`);
		});
	}
	if (document.documentElement.scrollWidth > window.innerWidth)
		problems.push("the page scrolls sideways");
	return problems;
}

/** One puzzle per theme, light and dark: the icon and name on its page and end screen, the icon and tint of its archive row. */
async function themeJourneys(browser: Browser) {
	const themed = [
		...new Map(playable.map((p) => [p.theme, p])).values(),
	].filter((p): p is Puzzle & { theme: ThemeId } => p.theme !== undefined);
	if (themed.length === 0) {
		console.log("· puzzles/ has no themed puzzle; themes not exercised");
		return;
	}
	for (const colorScheme of ["light", "dark"] as const) {
		const suffix = colorScheme === "dark" ? "-dark" : "";
		const context = await browser.newContext({
			viewport: PHONE,
			deviceScaleFactor: 2,
			colorScheme,
		});
		const page = await context.newPage();
		page.on("pageerror", (error) => {
			throw error;
		});
		const fonts: string[] = [];
		page.on("request", (request) => {
			if (request.resourceType() === "font") fonts.push(request.url());
		});
		const list = archiveList(page);
		const rowOf = (p: Puzzle) =>
			list.getByRole("link", {
				name: new RegExp(`^Rompecabezas #${p.id}(?!\\d)`),
			});
		const background = (p: Puzzle) =>
			rowOf(p).evaluate((el) => getComputedStyle(el).backgroundColor);
		for (const p of themed.toReversed()) {
			await page.goto(archiveOf(p));
			const plain = inMonth(playable, monthOf(p.date)).find((q) => !q.theme);
			await expectTheme(rowOf(p), p, false);
			expect(
				!plain || (await background(p)) !== (await background(plain)),
				`#${p.id}'s row should be tinted`,
			);
		}
		expect(
			fonts.length === 0,
			`the archive should load no font for its theme icons, got ${fonts.join(", ")}`,
		);
		await (themed[0] && rowOf(themed[0]))?.scrollIntoViewIfNeeded();
		const shots = [await snap(page, `archive-themes${suffix}.png`, "screen")];

		for (const p of themed) {
			await page.goto(`${ORIGIN}${BASE}/rompecabezas/${p.id}`);
			await page.getByLabel("Tablero").getByRole("button").first().waitFor();
			await expectMark(page, p);
			await expectTheme(page, p, true);
			const board = await boxOf(page.getByLabel("Tablero"));
			const path = join(EVIDENCE_DIR, `theme-${p.theme}${suffix}.png`);
			// The header alone: a screenshot of the board would give the words away.
			await page.screenshot({
				path,
				clip: { x: 0, y: 0, width: PHONE.width, height: Math.floor(board.y) },
			});
			shots.push(path);
			await page.evaluate(
				(entries) => {
					for (const [key, value] of entries) localStorage.setItem(key, value);
				},
				savedGame(p, "won"),
			);
			await page.reload();
			const dialog = page.getByRole("dialog");
			await dialog.waitFor();
			await expectMark(dialog, p);
			await expectTheme(dialog, p, true);
		}
		await context.close();
		console.log(
			`✔ themes show on the archive row, the puzzle page and the end screen${suffix ? " in dark mode" : ""}: ${themed.map((p) => THEMES[p.theme].name).join(", ")} (${shots.join(", ")})`,
		);
	}
}

/**
 * Nothing in the archive overflows, from a narrow phone to a desktop: the
 * calendar, the filter chips, the days' titles, with and without `Hoy`, and the
 * rows in every status, on every kind of puzzle, with their own texts and with a
 * three-digit number under the longest day, in light and dark mode, where a
 * theme's icon sits on a wider disc.
 */
async function archiveLayoutJourney(browser: Browser) {
	// One puzzle per kind of mark, with and without each theme, takes its turn as today's.
	const samples = [
		...new Map(playable.map((p) => [`${markName(p)} ${p.theme}`, p])).values(),
	];
	const states = Object.keys(ARCHIVE_STATES) as ArchiveState[];
	const runs = states.flatMap((state) =>
		(["light", "dark"] as const).map((colorScheme) => ({ state, colorScheme })),
	);
	await Promise.all(
		runs.map(async ({ state, colorScheme }) => {
			const context = await browser.newContext({
				viewport: { width: 320, height: 700 },
				deviceScaleFactor: 2,
				colorScheme,
			});
			const page = await context.newPage();
			page.on("pageerror", (error) => {
				throw error;
			});
			await page.addInitScript(
				(entries) => {
					for (const [key, value] of entries) localStorage.setItem(key, value);
				},
				playable.flatMap((p) => savedGame(p, state)),
			);
			const list = archiveList(page);
			for (const sample of samples) {
				await page.clock.setFixedTime(noonOf(dayOf(sample.date)));
				await page.goto(`${ORIGIN}${BASE}/archivo`);
				await list
					.getByRole("list", { name: `${longDayName(sample.date)} Hoy` })
					.getByRole("link", {
						name: new RegExp(`^Rompecabezas #${sample.id}(?!\\d)`),
					})
					.waitFor();
				expect(
					(await list
						.getByText(ARCHIVE_STATES[state], { exact: false })
						.count()) ===
						inMonth(playable, monthOf(sample.date)).filter((p) =>
							isOpen(p, dayOf(sample.date)),
						).length,
					`every row should read ${ARCHIVE_STATES[state]}`,
				);
				for (const texts of ["own", "longest"] as const) {
					if (texts === "longest")
						await list.evaluate((all) => {
							for (const link of all.querySelectorAll("ol a")) {
								const number = link.firstElementChild?.firstElementChild;
								if (number) number.textContent = "Rompecabezas #888";
							}
							for (const { firstChild } of all.querySelectorAll("h3"))
								if (firstChild)
									firstChild.textContent = "miércoles 30 de septiembre";
						});
					for (const width of [320, 360, PHONE.width, 768, 1280]) {
						await page.setViewportSize({ width, height: 700 });
						const problems = [
							...(await page.evaluate(archiveLayoutProblems)),
							...(await page.evaluate(calendarLayoutProblems)),
						];
						expect(
							problems.length === 0,
							`the archive should fit at ${width}px in ${colorScheme} mode with #${sample.id} as today's, got:\n  ${problems.join("\n  ")}`,
						);
					}
				}
			}
			await context.close();
		}),
	);
	console.log(
		`✔ no archive row, day title, filter chip or calendar day overflows from 320px up (${states.length} states x ${samples.length} kinds of puzzle, with and without Hoy, three-digit numbers, light and dark)`,
	);
}

/** With prefers-reduced-motion the same solve happens with no movement at all. */
async function reducedMotionJourney(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	const board = page.getByLabel("Tablero");
	const tiles = board.getByRole("button");
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${other.id}`);
	await tiles.first().waitFor();
	const [first] = other.groups;
	for (const word of first.words)
		await board.getByRole("button", { name: word, exact: true }).click();
	await page.getByRole("button", { name: "Enviar" }).click();
	await page.getByText(first.category, { exact: true }).first().waitFor();
	expect((await tiles.count()) === 12, "reduced motion still solves the group");
	const motion = await page.evaluate(
		() =>
			document
				.getAnimations()
				.filter((a) => a.id === "flip" || a instanceof CSSAnimation).length,
	);
	expect(motion === 0, `reduced motion should start no moves, found ${motion}`);
	const bar = await boxOf(board.locator("> div").first());
	expect(
		Math.abs(bar.y - (await boxOf(board)).y) < 2,
		"the bar should appear in the first row without animating",
	);
	console.log("✔ reduced motion skips the choreography");
	await context.close();
}
