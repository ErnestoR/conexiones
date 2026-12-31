import { join } from "node:path";
import type { Browser, Page } from "playwright";
import {
	type Group,
	isKids,
	type Puzzle,
	pictogramLabels,
} from "../../src/data/schema.ts";
import { dayName } from "../../src/game/calendar.ts";
import { dateOf, dayOf, isOpen } from "../../src/game/daily.ts";
import { BASE } from "../pages-server.ts";
import {
	boxOf,
	EVIDENCE_DIR,
	expect,
	PHONE,
	sleep,
	untilCount,
} from "./shared/basics.ts";
import {
	calendarDay,
	calendarLayoutProblems,
	dailyHeading,
	daySwitch,
	expectArchiveDays,
	expectTheme,
	lockedNotice,
	shapeOf,
} from "./shared/calendar-and-archive.ts";
import { untilFocusOn } from "./shared/focus.ts";
import {
	clueText,
	endButton,
	expectTips,
	GUARD_OVER_MS,
	pressed,
	solveAll,
	takeTip,
	tipButton,
	tipItems,
} from "./shared/game.ts";
import { openRules, tutorial } from "./shared/menu-and-tutorial.ts";
import {
	lastDay,
	midnightOf,
	noonOf,
	pathOf,
	playable,
	puzzle,
	puzzlesFor,
	savedGame,
	todayId,
} from "./shared/puzzles.ts";
import {
	expectInKids,
	KIDS_TODAY,
	kidsHeading,
	kidsIcon,
	kidsPage,
	ORDINARY_DAY,
	openKidsSite,
} from "./shared/sites.ts";
import { phoneOn, untilOffline } from "./shared/visitors.ts";

/** What `pnpm smoke kids` runs, in this order. */
export const JOURNEYS = [
	kidsPlayJourney,
	kidsEveryDayJourney,
	kidsLockedJourney,
	kidsLayoutJourney,
	instructionsJourney,
	kidsOfflineJourney,
];

/** Outside the kids section nothing but the icon leads to it. */
async function expectOutsideKids(page: Page, where: string) {
	await page
		.getByRole("navigation", { name: "Principal" })
		.getByRole("link", { name: "Archivo" })
		.waitFor();
	expect(
		(await page.locator('a[href*="/ninos"]').count()) === 1 &&
			(await kidsIcon(page).getAttribute("aria-current")) === null,
		`only the icon should lead to the kids section ${where}`,
	);
}

/** A child plays on a phone that has the stats of somebody else: a win and a loss, from the icon to the shared result, change none of them. */
async function kidsPlayJourney(browser: Browser) {
	const { words, pictures, themed, all } = await openKidsSite();
	const today = dayOf(KIDS_TODAY);
	const stats = JSON.stringify({
		v: 1,
		played: 7,
		won: 6,
		currentStreak: 3,
		maxStreak: 5,
		lastWonDay: today - 1,
	});
	const { page, open } = await kidsPage(browser, today, {
		saved: [["conexiones:stats", stats]],
	});
	const statsNow = () =>
		page.evaluate(() => localStorage.getItem("conexiones:stats"));
	const dialog = page.getByRole("dialog");
	const daysLink = page
		.getByRole("navigation", { name: "Principal" })
		.getByRole("link", { name: "Días" });

	await open("/");
	await dailyHeading(page, todayId(today)).waitFor();
	await expectOutsideKids(page, "on the home page");
	const title = await boxOf(
		page.getByRole("banner").getByRole("link", { name: "Conexiones" }),
	);
	const icon = await boxOf(kidsIcon(page));
	const gap = icon.x - (title.x + title.width);
	expect(
		gap >= 0 &&
			gap < 16 &&
			Math.min(icon.width, icon.height) >= 40 &&
			Math.abs(icon.y + icon.height / 2 - title.y - title.height / 2) < 3,
		`the icon should be right next to the title and easy to tap, got a gap of ${gap} and ${icon.width}x${icon.height}`,
	);

	await kidsIcon(page).click();
	await kidsHeading(page, themed, true).waitFor();
	await expectInKids(page, "on today's puzzle");
	await expectTheme(page, themed, true);
	expect(
		(await daySwitch(page).count()) === 0,
		"a kids puzzle should offer no other of its day",
	);
	await takeTip(page);
	await expectTips(page, 2, [clueText(themed.groups[0])]);
	await solveAll(page, themed);
	await dialog
		.getByText(`Conexiones para niños · ${dayName(themed.date)}`)
		.waitFor();
	await expectInKids(page, "on the end screen");
	const text = await dialog.innerText();
	expect(
		!/Racha|Jugados|Siguiente|#\d/.test(text),
		"a kids end screen should have no stats, number or next puzzle",
	);
	await dialog.getByRole("button", { name: "Compartir" }).click();
	await page.getByText("Resultado copiado").waitFor();
	const shared = await page.evaluate(() => navigator.clipboard.readText());
	expect(
		shared ===
			[
				`Conexiones para niños · ${dayName(themed.date)}`,
				"Pistas usadas: 1",
				"🟨🟨🟨🟨",
				"🟩🟩🟩🟩",
				"🟦🟦🟦🟦",
				"🟪🟪🟪🟪",
				"https://ernestor.github.io/conexiones/ninos",
			].join("\n"),
		`the shared text should say it is a kids puzzle, got:\n${shared}`,
	);

	await dialog.getByRole("link", { name: "Otros días" }).click();
	const states = async (expected: Map<Puzzle, string>) => {
		await page.getByRole("grid").waitFor();
		for (const [p, state] of expected)
			await page
				.locator(`[data-date="${p.date}"][aria-label*="${state}"]`)
				.waitFor();
	};
	await states(
		new Map([
			[words, "Sin jugar"],
			[pictures, "Sin jugar"],
			[themed, "Resuelto"],
			[all[3] as Puzzle, "Cerrado"],
		]),
	);
	await expectInKids(page, "on the calendar");

	// A day that was missed, lost this time.
	await calendarDay(page, pictures.date).getByRole("link").click();
	await kidsHeading(page, pictures).waitFor();
	await page.getByText("Forma cuatro grupos de cuatro dibujos.").waitFor();
	await expectInKids(page, "on another day's puzzle");
	const labels = pictogramLabels(pictures) ?? {};
	const guesses = pictures.groups.map((group, i) => [
		...group.words.slice(0, 3),
		(pictures.groups[(i + 1) % 4] as Group).words[0],
	]);
	const board = page.getByLabel("Tablero");
	for (const guess of guesses) {
		for (const glyph of guess)
			await board
				.getByRole("button", { name: labels[glyph] as string, exact: true })
				.click();
		await page.getByRole("button", { name: "Enviar" }).click();
		if (guess !== guesses.at(-1))
			await page.getByRole("button", { name: "Deseleccionar todo" }).click();
	}
	await endButton(page).click();
	await dialog.getByText("La próxima vez será").waitFor();
	expect(
		(await dialog.getByText(/Racha|Jugados/).count()) === 0,
		"a lost kids puzzle should show no stats",
	);
	await dialog.getByRole("link", { name: "Otros días" }).click();
	await states(new Map([[pictures, "No salió"]]));
	await page.reload();
	await states(
		new Map([
			[pictures, "No salió"],
			[themed, "Resuelto"],
		]),
	);
	expect(
		(await statsNow()) === stats,
		"kids puzzles should leave the stats and the streak as they were",
	);

	// The number of a kids puzzle opens it in its section, and the other way round nothing does.
	await open(`/rompecabezas/${words.id}`);
	await kidsHeading(page, words).waitFor();
	expect(
		new URL(page.url()).pathname === `${BASE}/ninos/${words.id}`,
		`an ordinary link to a kids puzzle should move to its section, got ${page.url()}`,
	);
	await expectInKids(page, "after an ordinary link");
	for (const path of [`/ninos/${puzzle.id}`, "/ninos/nada"]) {
		await open(path);
		await page.getByText("Ese rompecabezas no existe").waitFor();
		await expectInKids(page, `at ${path}`);
	}

	await daysLink.click();
	await page
		.getByRole("banner")
		.getByRole("link", { name: "Conexiones" })
		.click();
	await dailyHeading(page, todayId(today)).waitFor();
	await expectOutsideKids(page, "after the title");
	// The other way round: an ordinary win still counts, and only that one.
	const ordinary = puzzlesFor(today)[0] as Puzzle;
	await solveAll(page, ordinary);
	await dialog.getByText("Mejor racha").waitFor();
	await expectOutsideKids(page, "on an ordinary end screen");
	const after = JSON.parse((await statsNow()) as string);
	expect(
		after.played === 8 && after.won === 7 && after.currentStreak === 4,
		`an ordinary win should count as always, got ${JSON.stringify(after)}`,
	);
	console.log(
		"✔ kids puzzles are won, lost and shared in their section, and leave the stats and the streak alone",
	);
	await page.context().close();
}

/** What the kids section says on every kind of day, and that the ordinary pages say what they always did. */
async function kidsEveryDayJourney(browser: Browser) {
	const { words, pictures, themed, locked, all } = await openKidsSite();
	const at = (p: Puzzle) => dayOf(p.date);
	const days: [day: number, shown: Puzzle | null, note: RegExp][] = [
		[at(words) - 1, null, /^Se abre el jueves 3 de diciembre\.$/],
		[at(words), words, /^jueves 3 de diciembre$/i],
		[at(pictures), pictures, /^viernes 4 de diciembre$/i],
		[at(pictures) + 1, pictures, /^Hoy no hay uno nuevo\. ¡Juega este!$/],
		[at(themed), themed, /^domingo 6 de diciembre$/i],
		[at(locked) + 1, locked, /^¡Ya se abrieron todos! Por ahora no hay/],
		[lastDay + 400, locked, /^¡Ya se abrieron todos! Por ahora no hay/],
	];
	await Promise.all(
		days.map(async ([day, shown, note]) => {
			const when = `on ${dateOf(day)}`;
			const { page, open } = await kidsPage(browser, day);
			await open("/ninos");
			await page.getByText(note).waitFor();
			if (shown) {
				await kidsHeading(page, shown, at(shown) === day).waitFor();
				await untilCount(
					page.getByLabel("Tablero").getByRole("button"),
					16,
					`the kids board ${when}`,
				);
			} else
				expect(
					(await page.getByLabel("Tablero").count()) === 0,
					`no kids puzzle should be open ${when}`,
				);
			await expectInKids(page, when);

			await open("/ninos/dias");
			await page.getByRole("grid").waitFor();
			const linked = await page
				.locator("main table a")
				.evaluateAll((links) => links.length);
			// All four are in December, so there is no other month to go to.
			for (const step of ["Mes anterior", "Mes siguiente"])
				expect(
					await page.getByRole("button", { name: step }).isDisabled(),
					`${step} should lead to no month without kids puzzles ${when}`,
				);
			await open("/ninos/dias?mes=2027-01");
			await page.getByRole("grid", { name: "diciembre de 2026" }).waitFor();
			expect(
				linked === all.filter((p) => isOpen(p, day)).length,
				`the kids calendar should lead to every open puzzle and to no other ${when}, got ${linked}`,
			);

			await open("/");
			const [start] = puzzlesFor(day);
			await (start
				? dailyHeading(page, start.id)
				: lockedNotice(page)
			).waitFor();
			await expectOutsideKids(page, `on the home page ${when}`);
			await open("/archivo");
			await page.getByRole("grid").waitFor();
			await expectArchiveDays(
				page,
				playable.filter((p) => isOpen(p, day)),
				day,
				`with kids puzzles ${when}`,
			);
			await expectOutsideKids(page, `in the archive ${when}`);
			await page.context().close();
		}),
	);
	// With every ordinary puzzle played, `Aleatorio` picks among all it has: never a kids one, which is still unplayed.
	const { page, open } = await kidsPage(browser, dayOf(themed.date), {
		saved: playable.flatMap((p) => savedGame(p, "won")),
	});
	await open("/archivo");
	await page.getByRole("button", { name: "Aleatorio" }).click();
	await page.waitForURL(/\/rompecabezas\/\d+$/);
	expect(
		playable.some(({ id }) => page.url().endsWith(`/${id}`)),
		"Aleatorio should pick an ordinary puzzle",
	);
	await page.context().close();
	console.log(
		`✔ ${days.length} kinds of day have one kids puzzle or the latest one, and none on the ordinary pages`,
	);
}

/** Before its day a kids puzzle opens from nowhere and no built page holds its words; at midnight it opens by itself. */
async function kidsLockedJourney(browser: Browser) {
	const { pages, themed, locked, all } = await openKidsSite();
	const today = dayOf(KIDS_TODAY);
	const { page, open } = await kidsPage(browser, today);
	for (const path of ["ninos", "rompecabezas"])
		for (const query of ["", "?spa"]) {
			await open(`/${path}/${locked.id}${query}`);
			await page.getByText("Se abre el lunes 7 de diciembre.").waitFor();
			await kidsHeading(page, locked).waitFor();
			await expectInKids(page, "on a locked puzzle");
			expect(
				(await page.getByLabel("Tablero").count()) === 0,
				"a kids puzzle should show no board before its day",
			);
		}
	const shapes = new Set<string>();
	for (const path of ["/ninos/", "/ninos/dias/", ...all.map(pathOf)]) {
		const response = await page.request.get(`${pages.origin}${BASE}${path}`);
		expect(response.ok(), `${path} should have a page of its own`);
		const html = await response.text();
		for (const p of all)
			for (const text of [
				...p.words,
				...p.groups.flatMap(({ category, clue }) => [category, clue]),
			])
				expect(!html.includes(text), `${path} should hold no puzzle's text`);
		if (/\d/.test(path)) shapes.add(shapeOf(html));
	}
	expect(
		shapes.size === 2,
		`the built kids pages should differ in nothing but the number, the month and the font, got ${shapes.size} kinds`,
	);
	await page.context().close();

	const before = async (path: string) => {
		const { page, open } = await kidsPage(browser, today);
		await page.clock.install({ time: midnightOf(today + 1).getTime() - 4000 });
		await open(path);
		return page;
	};
	const [own, home, days] = (await Promise.all(
		[pathOf(locked), "/ninos", "/ninos/dias"].map(before),
	)) as [Page, Page, Page];
	await Promise.all([
		own.getByLabel("Tablero").waitFor(),
		(async () => {
			await kidsHeading(home, themed, true).waitFor();
			await home.getByLabel("Tablero").getByRole("button").first().click();
			await home
				.getByText(`¡Ya se abrió el del ${dayName(locked.date)}!`)
				.waitFor();
			expect(
				(await pressed(home.getByLabel("Tablero")).count()) === 1,
				"midnight should not take the board away from a child",
			);
			await home.getByRole("button", { name: "Jugar" }).click();
			await home.getByText(/^lunes 7 de diciembre$/i).waitFor();
		})(),
		(async () => {
			const day = calendarDay(days, locked.date);
			await day.waitFor();
			expect(
				(await day.getByRole("link").count()) === 0,
				"a kids day should not open before midnight",
			);
			await days.setViewportSize({ width: 390, height: 240 });
			await day.focus();
			const place = await days.evaluate(() => {
				scrollTo(0, document.body.scrollHeight);
				return scrollY;
			});
			await day.getByRole("link").waitFor();
			await untilFocusOn(
				day.getByRole("link"),
				"on the day that had it when it opened",
			);
			const now = await days.evaluate(() => scrollY);
			expect(
				place > 200 && now === place,
				`midnight should not scroll the page, which was at ${place} and is at ${now}`,
			);
		})(),
	]);
	for (const page of [own, home, days]) await page.context().close();
	console.log(
		"✔ a kids puzzle is locked until midnight, and no built page gives it away",
	);
}

/** Everything wrong with how the top bar fits the screen: a link or the menu's button missing, cut off, hard to tap, on top of another or, when it has to be `oneLine`, not on the same line. */
function barProblems(oneLine: boolean): string[] {
	const found: string[] = [];
	// The archive opens scrolled to today.
	scrollTo(0, 0);
	if (document.documentElement.scrollWidth > innerWidth)
		found.push("the page scrolls sideways");
	// Without the button that skips it, which only the keyboard sees.
	const bar = [
		...document.querySelectorAll("header :is(a, button):not([data-skip])"),
	].map((element) => {
		const box = element.getBoundingClientRect();
		const name = element.getAttribute("aria-label") ?? element.textContent;
		return { element, name, box, middle: box.y + box.height / 2 };
	});
	const names = bar.map(({ name }) => name).join(", ");
	if (!/^Conexiones, Niños, Hoy, (Archivo|Días), Menú$/.test(names))
		found.push(`the bar has ${names}`);
	bar.forEach(({ element, name, box, middle }, i) => {
		if (box.left < 0 || box.right > innerWidth)
			found.push(`${name} leaves the screen`);
		if (oneLine && Math.abs(middle - (bar[0]?.middle ?? 0)) > 3)
			found.push(`${name} is on another line`);
		for (const other of bar.slice(i + 1))
			if (
				box.left < other.box.right - 0.1 &&
				other.box.left < box.right - 0.1 &&
				box.top < other.box.bottom &&
				other.box.top < box.bottom
			)
				found.push(`${name} and ${other.name} overlap`);
		// The title is as tall as its text, and the end screen covers the bar.
		if (name === "Conexiones" || document.querySelector("dialog:modal")) return;
		// 40px each way, up to the last pixel. A link takes taps a little above and below its box.
		const taps = [middle - 19, middle + 19].every(
			(y) =>
				document
					.elementFromPoint(box.x + box.width / 2, y)
					?.closest("a, button") === element,
		);
		if (box.width < 40 || !taps) found.push(`${name} is hard to tap`);
	});
	return found;
}

/** The bar and the kids pages fit the narrowest phones, in light and dark. */
async function kidsLayoutJourney(browser: Browser) {
	const { words, pictures, themed } = await openKidsSite();
	const today = dayOf(KIDS_TODAY);
	const shots: string[] = [];
	for (const width of [320, PHONE.width])
		for (const dark of [false, true]) {
			const { page, open } = await kidsPage(browser, today, {
				width,
				dark,
				saved: [...savedGame(words, "won"), ...savedGame(pictures, "lost")],
			});
			for (const [name, path] of [
				["normal", "/"],
				["today", "/ninos"],
				["pictures", "/ninos/dias"],
				["end", pathOf(words)],
				["days", "/ninos/dias"],
			] as const) {
				await open(path);
				await (path === "/ninos/dias"
					? page.getByRole("grid")
					: page.getByLabel("Tablero")
				).waitFor();
				if (name === "pictures") {
					await calendarDay(page, pictures.date).getByRole("link").click();
					await page.getByRole("dialog").waitFor();
					await page.getByRole("button", { name: "Ver tablero" }).click();
				}
				if (name === "end") await page.getByRole("dialog").waitFor();
				await page.evaluate(() => document.fonts.ready);
				const problems = await page.evaluate(barProblems, true);
				if (name === "days")
					problems.push(...(await page.evaluate(calendarLayoutProblems)));
				expect(
					problems.length === 0,
					`the ${name} page should fit ${width}px, got ${problems.join("; ")}`,
				);
				// The ordinary board has real words on it.
				if (name === "normal") continue;
				const shot = `kids-${name}-${width}${dark ? "-dark" : ""}.png`;
				await page.screenshot({ path: join(EVIDENCE_DIR, shot) });
				shots.push(shot);
			}
			await calendarDay(page, themed.date)
				.locator(`[data-theme="${themed.theme}"]`)
				.waitFor();
			await page.context().close();
		}
	// Where the bar has no room for one line: a very narrow screen, and larger text.
	const tight: [width: number, text: number][] = [
		[280, 100],
		[300, 100],
		[320, 110],
		[360, 125],
	];
	await Promise.all(
		tight.map(async ([width, text]) => {
			const { page, open } = await kidsPage(browser, today, { width });
			for (const path of ["/", "/archivo", "/ninos", "/ninos/dias"]) {
				await open(path);
				await page
					.getByLabel("Tablero")
					.or(page.getByRole("grid"))
					.first()
					.waitFor();
				await page.addStyleTag({ content: `html{font-size:${text}%}` });
				const problems = await page.evaluate(barProblems, false);
				expect(
					problems.length === 0,
					`${path} should fit ${width}px with text at ${text}%, got ${problems.join("; ")}`,
				);
			}
			await page.context().close();
		}),
	);
	console.log(
		`✔ the kids section fits 320 and ${PHONE.width}px in light and dark (${shots.length} screenshots, ${EVIDENCE_DIR}/kids-*.png)`,
	);
}

/**
 * On a pictogram puzzle nothing that a player reads or hears calls the tiles
 * words, and on a text puzzle nothing calls them pictures, in both sections:
 * the line above the board, the help, the tips and the end screen.
 */
async function instructionsJourney(browser: Browser) {
	const { words, pictures, ordinary } = await openKidsSite();
	const WORDS = /palabra/i;
	const PICTURES = /imagen|imágenes|pictograma|dibujo/i;
	const shots: string[] = [];
	const visit = async (p: Puzzle, entries: string, inHelp: string) => {
		const { page, open } = await kidsPage(browser, ORDINARY_DAY);
		const wrong = p.tiles === "pictogram" ? WORDS : PICTURES;
		const expectRight = async (where: string) => {
			const body = page.locator("body");
			// What is seen, and what a screen reader says: names, states and hidden text.
			const said = `${await body.innerText()}\n${await body.ariaSnapshot()}`;

			const found = said.split("\n").find((line) => wrong.test(line));
			expect(
				!found,
				`${where} of a ${p.tiles} puzzle in ${pathOf(p)} should not say "${found}"`,
			);
		};
		await open(pathOf(p));
		await page.getByText(`Forma cuatro grupos de cuatro ${entries}.`).waitFor();
		await openRules(page);
		const help = tutorial(page);
		await help.getByText(`cuatro ${inHelp}`).first().waitFor();
		await expectRight("the help");
		for (const width of [320, PHONE.width]) {
			await page.setViewportSize({ width, height: PHONE.height });
			expect(
				await help.evaluate((el) => el.scrollWidth <= el.clientWidth),
				`the help should fit ${width}px`,
			);
			await page.evaluate(() => document.fonts.ready);
			const kind = `${isKids(p) ? "kids" : "ordinary"}-${p.tiles}`;
			const shot = `help-${kind}-${width}.png`;
			await page.screenshot({ path: join(EVIDENCE_DIR, shot) });
			shots.push(shot);
		}
		await help.getByRole("button", { name: "Cerrar" }).click();
		for (const left of [2, 1, 0]) {
			await tipButton(page).click();
			await untilCount(tipItems(page), 3 - left, "the tips in sight");
			await sleep(GUARD_OVER_MS);
		}
		await tipItems(page)
			.getByText(new RegExp(`${entries} marcad[ao]s van junt[ao]s`))
			.waitFor();
		await expectRight("the tips");
		await solveAll(page, p);
		await page.getByRole("dialog").waitFor();
		await expectRight("the end screen");
		await page.context().close();
	};
	await Promise.all([
		visit(ordinary.words, "palabras", "palabras"),
		visit(ordinary.pictures, "pictogramas", "imágenes"),
		visit(words, "palabras", "palabras"),
		visit(pictures, "dibujos", "dibujos"),
	]);
	console.log(
		`✔ the instructions talk about words or pictures, as the board does, in both sections (${shots.length} screenshots, ${EVIDENCE_DIR}/help-*.png)`,
	);
}

/** After one visit to the ordinary game, the kids section works without a network. */
async function kidsOfflineJourney(browser: Browser) {
	const { pages: site, words, pictures, themed } = await openKidsSite();
	const { pages, context, open } = await phoneOn(browser, site.site);
	await context.clock.setSystemTime(noonOf(dayOf(KIDS_TODAY)));
	const first = await open("/");
	await untilOffline(first);
	await first.close();
	pages.network = "down";
	const page = await open("/ninos");
	await kidsHeading(page, themed, true).waitFor();
	await expectInKids(page, "offline");
	await page.goto(`${pages.origin}${BASE}${pathOf(pictures)}`);
	await kidsHeading(page, pictures).waitFor();
	await page.evaluate(() => document.fonts.ready);
	expect(
		await page.evaluate(
			(glyphs) => document.fonts.check('32px "Noto Emoji"', glyphs),
			pictures.words.join(""),
		),
		"a kids puzzle should have its drawings offline",
	);
	await solveAll(page, pictures);
	await page.getByRole("dialog").waitFor();
	await page.goto(`${pages.origin}${BASE}/rompecabezas/${words.id}`);
	await kidsHeading(page, words).waitFor();
	await page.goto(`${pages.origin}${BASE}/ninos/dias`);
	await calendarDay(page, pictures.date)
		.getByRole("link", { name: /Resuelto/ })
		.waitFor();
	await expectInKids(page, "on the calendar, offline");
	console.log("✔ the kids section works offline");
	await context.close();
	pages.close();
}
