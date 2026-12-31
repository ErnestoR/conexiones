import type { Browser, Locator } from "playwright";
import {
	ARCHIVE_FILTERS,
	FILTER_SLUGS,
	isKids,
	type Puzzle,
} from "../../src/data/schema.ts";
import { THEMES, themeOfDay } from "../../src/data/themes.ts";
import {
	dayName,
	longDayName,
	type Month,
	monthName,
	monthOf,
	nextMonth,
} from "../../src/game/calendar.ts";
import { currentDate, dateOf, dayOf, isOpen } from "../../src/game/daily.ts";
import { BASE } from "../pages-server.ts";
import {
	expect,
	ORIGIN,
	PHONE,
	sleep,
	snap,
	untilCount,
	watched,
} from "./shared/basics.ts";
import {
	archiveList,
	archiveOf,
	calendarDay,
	chipFor,
	dailyHeading,
	daySwitch,
	expectArchiveDays,
	expectMark,
	expectTheme,
	lockedNotice,
	shapeOf,
	untilFocused,
} from "./shared/calendar-and-archive.ts";
import { mistakeDots, pressed, solveAll } from "./shared/game.ts";
import {
	ARCHIVE_STATES,
	dates,
	everyPlayable,
	lastDay,
	listedUnder,
	midnightOf,
	noonOf,
	other,
	pathOf,
	playable,
	puzzle,
	puzzlesFor,
	savedGame,
	todayId,
	typeName,
} from "./shared/puzzles.ts";
import { comeBack, countLoads } from "./shared/visitors.ts";

/** What `pnpm smoke days` runs, in this order. */
export const JOURNEYS = [
	dailyPuzzlesJourney,
	lockedJourney,
	midnightJourney,
	lateWinJourney,
	timeZoneJourney,
	daySwitchJourney,
	calendarJourney,
	archiveOpeningJourney,
	monthWithoutPuzzlesJourney,
	oldSavesJourney,
	resumedAppJourney,
	replacedPuzzleJourney,
];

const firstDay = dayOf(dates[0] as string);

/** What the site shows on every kind of day: one with some of the types, a themed one, one without puzzles, before the first and after the last. */
async function dailyPuzzlesJourney(browser: Browser) {
	const kinds = new Map(
		dates.map((date) => [puzzlesFor(dayOf(date)).map(typeName).join(), date]),
	);
	const empty = dates
		.map((date) => dayOf(date) + 1)
		.find((day) => day < lastDay && !dates.includes(dateOf(day)));
	const days = [
		...new Set([
			firstDay - 1,
			firstDay,
			...[...kinds.values()].map(dayOf),
			...playable.filter((p) => p.theme).map((p) => dayOf(p.date)),
			...(empty === undefined ? [] : [empty]),
			lastDay,
			lastDay + 1,
			lastDay + 400,
		]),
	];
	const visit = async (day: number) => {
		const context = await browser.newContext({ viewport: PHONE });
		const page = watched(await context.newPage());
		await page.clock.setFixedTime(noonOf(day));
		const shown = puzzlesFor(day);
		const isFilled = dates.includes(dateOf(day));
		await page.goto(`${ORIGIN}${BASE}/`);
		const [start] = shown;
		if (start) {
			await page
				.getByRole("heading", {
					name: `Rompecabezas ${isFilled ? "de hoy · " : ""}#${start.id}`,
					exact: true,
				})
				.waitFor();
			await untilCount(
				page.getByLabel("Tablero").getByRole("button"),
				16,
				`the board of ${dateOf(day)}`,
			);
		} else await lockedNotice(page).waitFor();
		expect(
			(await page.getByText(/^Hoy no hay rompecabezas nuevos/).count()) ===
				(start && !isFilled ? 1 : 0),
			`${dateOf(day)} should say so when it has no puzzle of its own, and only then`,
		);
		const names = await daySwitch(page).getByRole("link").allTextContents();
		expect(
			names.join() ===
				(shown.length > 1 ? shown : [])
					.map((p) => `${typeName(p)}, Sin jugar`)
					.join(),
			`${dateOf(day)} should offer its ${shown.length} puzzle(s), got ${names.join(" / ")}`,
		);

		await page.goto(`${ORIGIN}${BASE}/archivo`);
		await page.getByRole("grid").waitFor();
		const open = playable.filter((p) => isOpen(p, day));
		await expectArchiveDays(page, open, day, `on ${dateOf(day)}`);
		const linked = await page
			.locator('main a[href*="/rompecabezas/"]')
			.evaluateAll((links) =>
				links.map((link) => Number(link.getAttribute("href")?.match(/\d+$/))),
			);
		expect(
			linked.every((id) => open.some((p) => p.id === id)),
			`the archive and the calendar should lead to no locked puzzle on ${dateOf(day)}`,
		);
		const random = page.getByRole("button", { name: "Aleatorio" });
		expect(
			(await random.isDisabled()) === (open.length === 0),
			"Aleatorio needs an open puzzle",
		);
		if (open.length > 0) {
			await random.click();
			await page.waitForURL(/\/rompecabezas\/\d+$/);
			await page.getByLabel("Tablero").waitFor();
		}
		await context.close();
	};
	await Promise.all(days.map(visit));
	console.log(
		`✔ ${days.length} kinds of day show their puzzles, or the latest ones before them (${days.map((day) => `${dateOf(day)} ${puzzlesFor(day).length}`).join(", ")})`,
	);
}

/** A puzzle whose day has not come opens from nowhere, and its built page says nothing about it. */
async function lockedJourney(browser: Browser) {
	const context = await browser.newContext({ viewport: PHONE });
	const page = watched(await context.newPage());
	const locked = playable.filter((p) => !isOpen(p, lastDay - 1));
	await page.clock.setFixedTime(noonOf(lastDay - 1));
	for (const p of locked)
		for (const query of ["", "?spa"]) {
			await page.goto(`${ORIGIN}${BASE}/rompecabezas/${p.id}${query}`);
			await lockedNotice(page).waitFor();
			await expectMark(page, p);
			await expectTheme(page, p, true);
			expect(
				(await page.getByLabel("Tablero").count()) === 0,
				`#${p.id} should show no board before its day`,
			);
		}
	const shot = await snap(page, "locked.png", "screen");
	// What is asked for in the URL is not one of today's.
	await page.goto(`${ORIGIN}${BASE}/?numero=${locked[0]?.id}`);
	await dailyHeading(page, todayId(lastDay - 1)).waitFor();

	// The number, the month, and whether the tiles are pictograms, are all that a built page tells.
	const shapes = new Map<string, number>();
	for (const p of everyPlayable) {
		const response = await context.request.get(`${ORIGIN}${BASE}${pathOf(p)}`);
		expect(response.ok(), `#${p.id} should have a page of its own`);
		const shape = shapeOf(await response.text());
		shapes.set(`${isKids(p)} ${p.tiles} ${shape}`, p.id);
	}
	const kinds = new Set(everyPlayable.map((p) => `${isKids(p)} ${p.tiles}`))
		.size;
	expect(
		shapes.size === kinds,
		`the built pages should differ in nothing but the number and the month, got ${shapes.size} kinds: #${[...shapes.values()].join(", #")}`,
	);
	console.log(
		`✔ a locked puzzle opens from no link, and no built page gives its puzzle away (${shot})`,
	);
	await context.close();
}

/** Midnight passes with the site open: a locked puzzle opens by itself, a game goes on, and nothing loads again. */
async function midnightJourney(browser: Browser) {
	const opening = puzzlesFor(lastDay)[0] as Puzzle;
	const before = todayId(lastDay - 1);
	const at = async (path: string) => {
		const context = await browser.newContext({ viewport: PHONE });
		const page = watched(await context.newPage());
		await page.clock.install({
			time: midnightOf(lastDay).getTime() - 4000,
		});
		await page.goto(`${ORIGIN}${BASE}${path}`);
		return page;
	};
	const [locked, home, archive] = await Promise.all(
		[`/rompecabezas/${opening.id}`, "/", "/archivo"].map(at),
	);
	if (!locked || !home || !archive) return;
	const date = dateOf(lastDay);
	const checks = [
		async () => {
			await lockedNotice(locked).waitFor();
			const loads = countLoads(locked);
			await locked.getByLabel("Tablero").waitFor();
			expect(loads.count === 0, "opening a puzzle should not load the page");
		},
		async () => {
			await dailyHeading(home, before).waitFor();
			const tiles = home.getByLabel("Tablero").getByRole("button");
			await tiles.first().click();
			await home
				.getByText(`¡Ya se abrieron los del ${dayName(date)}!`)
				.waitFor();
			await dailyHeading(home, before).waitFor();
			expect(
				(await pressed(home.getByLabel("Tablero")).count()) === 1,
				"midnight should not take the board away from the player",
			);
			await home.getByRole("button", { name: "Jugar" }).click();
			await dailyHeading(home, opening.id).waitFor();
		},
		async () => {
			const day = calendarDay(archive, date);
			await day.waitFor();
			expect(
				(await day.getByRole("link").count()) === 0,
				"a day should not open before midnight",
			);
			await day.getByRole("link").waitFor();
			const open = playable.filter((p) => isOpen(p, lastDay));
			await expectArchiveDays(archive, open, lastDay, "after midnight");
		},
	];
	await Promise.all(checks.map((check) => check()));
	for (const page of [locked, home, archive]) await page.context().close();
	console.log("✔ puzzles open at midnight with the page open");
}

/** A player who goes on with a day's puzzles after midnight still wins that day: the page says it is that day's, and the streak agrees. */
async function lateWinJourney(browser: Browser) {
	const date = dates.find(
		(d) => dates.includes(dateOf(dayOf(d) + 1)) && puzzlesFor(dayOf(d))[1],
	);
	if (!date) {
		console.log("· no two days in a row to win late in; not exercised");
		return;
	}
	const day = dayOf(date);
	const [lost, won] = puzzlesFor(day) as [Puzzle, Puzzle];
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = watched(await context.newPage());
	const midnight = midnightOf(day + 1).getTime();
	await page.clock.setFixedTime(midnight - 10 * 60_000);
	await page.goto(`${ORIGIN}${BASE}/`);
	await page.evaluate(
		(entries) => {
			for (const [key, value] of entries) localStorage.setItem(key, value);
		},
		[
			...savedGame(lost, "lost"),
			[
				"conexiones:stats",
				JSON.stringify({
					v: 1,
					played: 5,
					won: 4,
					currentStreak: 0,
					maxStreak: 3,
					lastWonDay: null,
				}),
			] as [string, string],
		],
	);
	await page.goto(`${ORIGIN}${BASE}/?numero=${lost.id}`);
	const dialog = page.getByRole("dialog");
	const next = dialog.getByRole("link", {
		name: `Siguiente: ${typeName(won)}`,
	});
	await next.waitFor();
	await page.clock.setFixedTime(midnight + 2 * 60_000);
	await next.click();
	await page
		.getByRole("heading", { name: `Rompecabezas de hoy · #${won.id}` })
		.waitFor();
	await solveAll(page, won);
	await dialog.waitFor();
	const numbers = (await dialog.locator("dd").allTextContents()).join(" ");
	expect(
		numbers === "6 5 1 3",
		`a win of ${date}'s puzzles just after midnight should count for that day, got ${numbers}`,
	);
	console.log("✔ a win just after midnight counts for the day on the page");
	await context.close();
}

/** A day begins at the player's own midnight, not at one instant for everybody. */
async function timeZoneJourney(browser: Browser) {
	const opening = puzzlesFor(lastDay)[0] as Puzzle;
	// Midnight in Mexico City (UTC-6), already that morning in Madrid and that evening in Kiribati.
	const midnight = Date.parse(`${opening.date}T06:00Z`);
	await Promise.all(
		(
			[
				["America/Mexico_City", false, true],
				["Europe/Madrid", true, true],
				["Pacific/Kiritimati", true, true],
				["Pacific/Pago_Pago", false, false],
			] as const
		).map(async ([timezoneId, before, after]) => {
			const context = await browser.newContext({ viewport: PHONE, timezoneId });
			const page = watched(await context.newPage());
			for (const [instant, isOpen] of [
				[midnight - 1000, before],
				[midnight, after],
			] as const) {
				await page.clock.setFixedTime(instant);
				await page.goto(`${ORIGIN}${BASE}/`);
				await dailyHeading(
					page,
					todayId(isOpen ? lastDay : lastDay - 1),
				).waitFor();
				await page.goto(`${ORIGIN}${BASE}/rompecabezas/${opening.id}`);
				await (isOpen
					? page.getByLabel("Tablero")
					: lockedNotice(page)
				).waitFor();
			}
			await context.close();
		}),
	);
	console.log("✔ a day begins at each player's own midnight (4 time zones)");
}

/** The day with the most puzzles, from the home page: from one to the next, and back to the first that is not finished. */
async function daySwitchJourney(browser: Browser) {
	const [date] = [...dates].sort(
		(a, b) => puzzlesFor(dayOf(b)).length - puzzlesFor(dayOf(a)).length,
	);
	const day = puzzlesFor(dayOf(date as string));
	const [first, second] = day;
	if (!first || !second) {
		console.log("· no day has two puzzles; the day switch is not exercised");
		return;
	}
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = watched(await context.newPage());
	await page.clock.setSystemTime(noonOf(dayOf(first.date)));
	await page.goto(`${ORIGIN}${BASE}/`);
	await dailyHeading(page, first.id).waitFor();
	const links = daySwitch(page).getByRole("link");
	const current = daySwitch(page).locator("[aria-current]");
	expect(
		(await current.textContent()) === `${typeName(first)}, Sin jugar`,
		"the switch should mark the puzzle on the board",
	);
	for (const [width, text] of [
		[320, 100],
		[360, 100],
		[PHONE.width, 100],
		[320, 125],
		[320, 150],
	] as const) {
		await page.setViewportSize({ width, height: PHONE.height });
		await page.evaluate((text) => {
			document.documentElement.style.fontSize = `${text}%`;
		}, text);
		const boxes = await links.evaluateAll((els) =>
			els.map((el) => {
				const { top, height, right } = el.getBoundingClientRect();
				const cut = el.scrollWidth > el.clientWidth || right > innerWidth;
				return { top, height, cut };
			}),
		);
		const where = `at ${width}px with text at ${text}%, got ${JSON.stringify(boxes)}`;
		expect(
			boxes.every(({ height, cut }) => height >= 44 && !cut),
			`the day's ${day.length} puzzles should be whole ${where}`,
		);
		// With larger letters they can take a second row, and the board's own buttons can be wider than the phone.
		if (text > 125) continue;
		expect(
			boxes.every(({ top }) => top === boxes[0]?.top) &&
				(await page.evaluate(
					() => document.documentElement.scrollWidth <= window.innerWidth,
				)),
			`the day's ${day.length} puzzles should fit in one row ${where}`,
		);
	}
	await page.evaluate(() =>
		document.documentElement.style.removeProperty("font-size"),
	);

	// By keyboard, to the second one and back.
	await links.nth(1).focus();
	await page.keyboard.press("Enter");
	await dailyHeading(page, second.id).waitFor();
	await untilFocused(page, second, "after the switch");
	expect(
		new URL(page.url()).searchParams.get("numero") === String(second.id),
		"the URL should keep the puzzle on the board",
	);
	await links.first().click();
	await dailyHeading(page, first.id).waitFor();
	await solveAll(page, first);
	const dialog = page.getByRole("dialog");
	await dialog
		.getByRole("link", { name: `Siguiente: ${typeName(second)}` })
		.click();
	await dailyHeading(page, second.id).waitFor();
	await untilFocused(page, second, "after `Siguiente`");
	expect(
		(await links.first().textContent()) === `${typeName(first)}, Resuelto`,
		"the switch should say which ones are solved",
	);
	await page.goto(`${ORIGIN}${BASE}/`);
	await dailyHeading(page, second.id).waitFor();
	expect(
		await page.evaluate(() => document.activeElement === document.body),
		"opening the page should not move the focus",
	);
	// The same on the puzzles' own pages.
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${second.id}`);
	await links.first().focus();
	await page.keyboard.press("Enter");
	await page.waitForURL(`${ORIGIN}${BASE}/rompecabezas/${first.id}`);
	// It is finished, so its end screen is what opens.
	await untilCount(
		dialog.locator("h2:focus"),
		1,
		"the end screen's title, focused, on a puzzle's own page",
	);
	console.log(
		`✔ the day's puzzles follow one another, from the first that is not finished (${day.length} on ${date})`,
	);
	await context.close();
}

/** The calendar: every month with puzzles, each day's results, and the theme of the days that have one. */
async function calendarJourney(browser: Browser) {
	const context = await browser.newContext({ viewport: PHONE });
	const page = watched(await context.newPage());
	await page.addInitScript(
		(entries) => {
			for (const [key, value] of entries) localStorage.setItem(key, value);
		},
		playable.flatMap((p, i) =>
			savedGame(
				p,
				(["won", "lost", "playing", "none"] as const)[i % 4] ?? "none",
			),
		),
	);
	const states = ["Resuelto", "Fallido", "En curso", "Sin jugar"];
	// Halfway through, so that there are days on both sides.
	const today = dayOf(dates[Math.floor(dates.length / 2)] as string);
	await page.clock.setFixedTime(noonOf(today));
	const first = monthOf(dates[0] as string);
	const last = monthOf(dates.at(-1) as string);
	await page.goto(`${ORIGIN}${BASE}/archivo?mes=${first}`);
	const previous = page.getByRole("button", { name: "Mes anterior" });
	const next = page.getByRole("button", { name: "Mes siguiente" });
	await page.getByRole("grid", { name: monthName(first) }).waitFor();
	expect(await previous.isDisabled(), "the calendar starts at its first month");
	for (let month = first; month <= last; month = nextMonth(month)) {
		const table = page.getByRole("grid", { name: monthName(month) });
		await table.waitFor();
		for (const date of dates.filter((d) => monthOf(d) === month)) {
			const day = puzzlesFor(dayOf(date));
			const open = dayOf(date) <= today;
			const theme = day.find((p) => p.theme)?.theme ?? themeOfDay(date);
			const cell = calendarDay(page, date);
			const text = await page
				.locator(`[data-date="${date}"]`)
				.getAttribute("aria-label");
			const types = day.map(typeName);
			const expected = [
				longDayName(date) + (dayOf(date) === today ? ", hoy" : ""),
				...(theme ? [`Tema: ${THEMES[theme].name}`] : []),
				...(open
					? day.map(
							(p, i) =>
								`${types[i]}: ${(states[playable.indexOf(p) % 4] as string).toLowerCase()}`,
						)
					: [`Bloqueado hasta ese día: ${types.join(", ").toLowerCase()}`]),
			].join(". ");
			expect(
				text === expected,
				`${date} should read "${expected}", got "${text}"`,
			);
			expect(
				(await cell.locator("[data-result]").count()) === day.length,
				`${date} should show one mark per puzzle`,
			);
		}
		if (month === last) break;
		await next.click();
		await page.waitForURL((url) => url.searchParams.has("mes"));
	}
	expect(
		(await next.isDisabled()) || last < monthOf(dateOf(today)),
		"the calendar ends at its last month",
	);
	await page.reload();
	await page.getByRole("grid", { name: monthName(last) }).waitFor();
	// A month that does not exist is no month: the current one shows.
	for (const wrong of ["2026-13", "2026-1", "2027-00", "nada"]) {
		await page.goto(`${ORIGIN}${BASE}/archivo?mes=${wrong}`);
		await calendarDay(page, dateOf(today)).waitFor();
	}

	// A tap leads to that day's puzzles; today's are on the home page.
	await page.goto(`${ORIGIN}${BASE}/archivo?mes=${first}`);
	await calendarDay(page, dates[0] as string)
		.getByRole("link")
		.click();
	await page.getByRole("heading", { name: /^Rompecabezas #\d+$/ }).waitFor();
	expect(
		puzzlesFor(firstDay).some((p) => page.url().endsWith(`/${p.id}`)),
		"a day should lead to one of its puzzles",
	);
	await page.goto(`${ORIGIN}${BASE}/archivo`);
	await calendarDay(page, dateOf(today)).getByRole("link").click();
	await page.waitForURL(`${ORIGIN}${BASE}/`);
	console.log(
		`✔ the calendar shows every day's results (${monthName(first)} to ${monthName(last)})`,
	);
	await context.close();
}

/** Init script: every place where the archive has been painted, in order, since it was last emptied. A jump or an animation leaves more than one. */
function recordPlaces() {
	const places: number[] = [];
	(window as unknown as PlacesWindow).places = places;
	const look = () => {
		if (document.querySelector("#open-puzzles") && places.at(-1) !== scrollY)
			places.push(scrollY);
		requestAnimationFrame(look);
	};
	look();
}
type PlacesWindow = Window & { places: number[] };

/**
 * The archive opens on today's block, scrolled as little as that takes, in one
 * go and without touching the focus. Once it is open, or when the player comes
 * back to it, it stays where the player left it.
 */
async function archiveOpeningJourney(browser: Browser) {
	const date = dateOf(lastDay);
	const month = monthOf(date);
	const other = dates.map(monthOf).find((m) => m !== month);
	const without = ARCHIVE_FILTERS.find(
		(filter) => !listedUnder[filter].some((p) => p.date === date),
	);
	const open = async (options: Parameters<Browser["newContext"]>[0]) => {
		const context = await browser.newContext(options);
		await context.addInitScript(recordPlaces);
		const page = watched(await context.newPage());
		const block = page.locator(`div:has(> #day-${date})`);
		return {
			page,
			block,
			/** Where the archive is, once it has been left alone for a while, and what it did to get there `from` a place where it was open already. */
			settled: async (from?: number) => {
				await archiveList(page).waitFor();
				await sleep(300);
				return page.evaluate(
					(from) => ({
						y: scrollY,
						places: (window as unknown as PlacesWindow).places
							.splice(0)
							.filter((place) => place !== from),
						focus: document.activeElement?.textContent ?? "",
						isBody: document.activeElement === document.body,
					}),
					from,
				);
			},
			/** A tap that scrolls nothing itself, as `click` would. */
			tap: (target: Locator) =>
				target.evaluate((el) => (el as HTMLElement).click()),
		};
	};
	type Visit = Awaited<ReturnType<typeof open>>;
	const expectStill = async (
		{ settled }: Visit,
		expected: number,
		when: string,
		from?: number,
	) => {
		const { y, places } = await settled(from);
		expect(
			Math.abs(y - expected) <= 1 && places.length <= 1,
			`the archive should stay at ${expected} ${when}, went through ${places.join(", ")} to ${y}`,
		);
	};
	const expectOnToday = async (visit: Visit, how: string, from?: number) => {
		const { y, places, ...focus } = await visit.settled(from);
		const { top, bottom, height } = await visit.block.evaluate((el) => {
			const { top, bottom } = el.getBoundingClientRect();
			return { top, bottom, height: innerHeight };
		});
		const MARGIN = 16;
		const needed = Math.max(0, y + bottom + MARGIN - height);
		expect(
			top >= 0 && Math.abs(y - needed) <= 1,
			`today's block should be in sight, ${how}, after scrolling ${needed}, got ${y} with the block from ${top} to ${bottom} of ${height}`,
		);
		expect(
			places.length === (y === from ? 0 : 1),
			`the archive should be painted in one place only, ${how}, got ${places.join(", ")}`,
		);
		return { y, ...focus };
	};

	const sizes = [
		{ width: 320, height: 568 },
		PHONE,
		// The calendar and today's block both fit.
		{ width: 1280, height: 1400 },
	];
	const visit = async (viewport: (typeof sizes)[number]) => {
		const visit = await open({
			viewport,
			reducedMotion: viewport === PHONE ? "reduce" : "no-preference",
		});
		const { page, tap, settled } = visit;
		const size = `at ${viewport.width}x${viewport.height}`;
		await page.goto(`${ORIGIN}${BASE}/`);
		await dailyHeading(page, todayId(lastDay)).waitFor();
		await page.getByRole("link", { name: "Archivo", exact: true }).click();
		const { y, focus } = await expectOnToday(visit, `from a link ${size}`);
		expect(focus === "Archivo", `the focus should stay on the link ${size}`);
		for (const query of ["", "?spa"]) {
			await page.goto(`${ORIGIN}${BASE}/archivo${query}`);
			const { isBody } = await expectOnToday(visit, `at its address ${size}`);
			expect(isBody, `opening the archive should focus nothing ${size}`);
		}

		// Open, it only goes where the player takes it.
		const chips = page.getByRole("group", { name: "Filtrar rompecabezas" });
		for (const filter of [...ARCHIVE_FILTERS.map(chipFor), "Todos"]) {
			await tap(chips.getByRole("button", { name: filter }));
			await expectStill(visit, y, `after a tap on ${filter} ${size}`);
		}
		const back = other && other < month ? "Mes anterior" : "Mes siguiente";
		const forth = back === "Mes anterior" ? "Mes siguiente" : "Mes anterior";
		if (other) {
			// With its buttons in sight. From further down Chromium scrolls by the week that a month has more, so that nothing moves on the screen.
			await page.evaluate(() => scrollTo(0, 40));
			const { y: near } = await settled();
			for (const step of [back, forth]) {
				await tap(page.getByRole("button", { name: step }));
				await expectStill(visit, near, `after a tap on ${step} ${size}`);
			}
		}

		// Its link opens it again, on today, and back finds what the player left.
		const link = page.getByRole("link", { name: "Archivo", exact: true });
		const changes = [
			chips.getByRole("button", { name: chipFor(without ?? "easy") }),
			...(other ? [page.getByRole("button", { name: back })] : []),
			chips.getByRole("button", { name: "Todos" }),
		];
		for (const change of changes) {
			await tap(change);
			await page.evaluate(() => scrollTo(0, 40));
			const { y: left } = await settled();
			const how = `after a change of month or filter ${size}`;
			await tap(link);
			await visit.block.waitFor();
			await expectOnToday(visit, `from its link ${how}`, left);
			await page.goBack();
			await expectStill(visit, left, `back ${how}`, y);
			await page.goForward();
			await expectStill(visit, y, `forward ${how}`, left);
		}

		// Back from a puzzle, and after a reload, it is where the player left it.
		const last = archiveList(page).getByRole("link").last();
		await last.scrollIntoViewIfNeeded();
		const { y: left } = await settled();
		await tap(last);
		await page.getByLabel("Tablero").waitFor();
		await page.goBack();
		await expectStill(visit, left, `back from a puzzle ${size}`);
		// Every page below comes from the shell, as from the service worker: Pages redirects `/archivo`, and with that a reload loses its place in the history.
		await page.goto(`${ORIGIN}${BASE}/archivo?spa`);
		await last.scrollIntoViewIfNeeded();
		const { y: before } = await settled();
		await page.reload();
		await expectStill(visit, before, `after a reload ${size}`);

		// Without today's block it stays at the top, also when the block comes up later.
		if (without) {
			await page.goto(
				`${ORIGIN}${BASE}/archivo?spa&dificultad=${FILTER_SLUGS[without]}`,
			);
			await expectStill(visit, 0, `with today filtered out ${size}`);
			expect((await visit.block.count()) === 0, `${without} should hide today`);
			await tap(chips.getByRole("button", { name: "Todos" }));
			await visit.block.waitFor();
			await expectStill(visit, 0, `with today back in the list ${size}`);
		}
		if (other) {
			await page.goto(`${ORIGIN}${BASE}/archivo?spa&mes=${other}`);
			await expectStill(visit, 0, `in another month ${size}`);
			await tap(page.getByRole("button", { name: forth }));
			await visit.block.waitFor();
			await expectStill(visit, 0, `on the way to this month ${size}`);
			await tap(
				calendarDay(
					page,
					dates.find((d) => monthOf(d) === month) as string,
				).getByRole("link"),
			);
			await page.getByLabel("Tablero").waitFor();
			await page.goBack();
			await visit.block.waitFor();
			await expectStill(visit, 0, `back from a day of the calendar ${size}`);
			await page.reload();
			await visit.block.waitFor();
			await expectStill(visit, 0, `after reloading that ${size}`);
		}
		await page.context().close();
		return y;
	};
	const scrolled = await Promise.all(sizes.map(visit));
	expect(
		(scrolled[0] as number) > 0 && scrolled.at(-1) === 0,
		`a phone should scroll to today and a tall screen should not, got ${scrolled.join(", ")}`,
	);
	console.log(
		`✔ the archive opens on today's block, once, and stays where the player leaves it (scrolled ${sizes.map(({ width, height }, i) => `${scrolled[i]} at ${width}x${height}`).join(", ")})`,
	);
	if (!without) console.log("· no filter hides today's puzzles; not exercised");
	if (!other) console.log("· every puzzle is in one month; not exercised");
}

/** A month that begins before it has a puzzle: the archive opens on the latest ones, like the home page, and the player can still go to the new month. */
async function monthWithoutPuzzlesJourney(browser: Browser) {
	const latest = monthOf(dateOf(lastDay));
	const empty = nextMonth(latest);
	const today = dayOf(`${empty}-01`);
	const context = await browser.newContext({ viewport: PHONE });
	await context.addInitScript(recordPlaces);
	const page = watched(await context.newPage());
	await page.clock.setFixedTime(noonOf(today));
	const expectMonth = async (month: Month, when: string) => {
		await page.getByRole("grid", { name: monthName(month) }).waitFor();
		await expectArchiveDays(page, playable, today, when, month);
	};
	const link = page.getByRole("link", { name: "Archivo", exact: true });
	await page.goto(`${ORIGIN}${BASE}/`);
	await link.click();
	await expectMonth(latest, `at the start of ${empty}`);
	await sleep(300);
	const places = await page.evaluate(
		() => (window as unknown as PlacesWindow).places,
	);
	expect(
		places.join() === "0",
		`without a block for today the archive should scroll nowhere, got ${places.join(", ")}`,
	);
	await page.getByRole("button", { name: "Mes siguiente" }).click();
	await expectMonth(empty, "in the month that the player chose");
	await page.reload();
	await expectMonth(empty, "in that month after a reload");
	await page.goto(`${ORIGIN}${BASE}/archivo?mes=${empty}`);
	await expectMonth(empty, "in that month at its address");
	await link.click();
	await expectMonth(latest, "opened again");
	console.log(
		`✔ in a month without puzzles the archive opens on the latest ones (${monthName(latest)} on ${dateOf(today)})`,
	);
	await context.close();
}

/** Games and stats saved before puzzles had dates still count: they are in the calendar, also the one of a puzzle that was open and is locked again, and the streak goes on. */
async function oldSavesJourney(browser: Browser) {
	const past = playable.filter((p) => dayOf(p.date) < lastDay);
	const [won, lost] = past;
	const target = puzzlesFor(lastDay)[0] as Puzzle;
	if (!won || !lost) return;
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = watched(await context.newPage());
	const filled = currentDate(playable, lastDay - 1) as string;
	const stats = {
		v: 1,
		played: 9,
		won: 7,
		currentStreak: 4,
		maxStreak: 5,
		lastWonDay: dayOf(filled),
	};
	await page.addInitScript(
		(entries) => {
			for (const [key, value] of entries)
				if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[
			...savedGame(won, "won"),
			...savedGame(lost, "lost"),
			["conexiones:stats", JSON.stringify(stats)] as [string, string],
		],
	);
	for (const [p, state] of [
		[won, "won"],
		[lost, "lost"],
	] as const) {
		await page.goto(`${ORIGIN}${BASE}/archivo?mes=${monthOf(p.date)}`);
		await calendarDay(page, p.date)
			.locator(`[data-result="${state}"]`)
			.first()
			.waitFor();
	}
	// Played before it got its date: locked until then, and its game is there when it opens.
	await page.clock.setFixedTime(noonOf(lastDay - 1));
	await page.goto(`${ORIGIN}${BASE}/`);
	await page.evaluate(
		([key, value]) => localStorage.setItem(key, value),
		savedGame(target, "playing")[0] as [string, string],
	);
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${target.id}`);
	await lockedNotice(page).waitFor();
	await page.goto(`${ORIGIN}${BASE}/archivo?mes=${monthOf(target.date)}`);
	const day = calendarDay(page, target.date);
	await day.locator('[data-result="locked"]').first().waitFor();
	await page.clock.setFixedTime(noonOf(lastDay));
	await comeBack(page);
	await day.locator('[data-result="playing"]').waitFor();

	await page.goto(`${ORIGIN}${BASE}/`);
	await dailyHeading(page, target.id).waitFor();
	await mistakeDots(page, 3).waitFor();
	await solveAll(page, target);
	const shown = page.getByRole("dialog").locator("dd");
	await shown.first().waitFor();
	const numbers = (await shown.allTextContents()).join(" ");
	expect(
		numbers === "10 8 5 5",
		`a win should add to the saved stats and streak, got ${numbers}`,
	);
	console.log("✔ older games and stats are kept, and the streak goes on");
	await context.close();
}

/** After `generate --replace-all` a number can hold a new puzzle: the old one's save must not count as played. */
async function replacedPuzzleJourney(browser: Browser) {
	const [saved] = savedGame(other, "won");
	if (other === puzzle || !saved) {
		console.log("· one playable puzzle; replaced-puzzle journey not exercised");
		return;
	}
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	// Another puzzle's finished game under this puzzle's number, seeded once.
	await page.addInitScript(
		([key, value]) => {
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[`conexiones:puzzle:${puzzle.id}`, saved[1]] as const,
	);
	await page.goto(archiveOf(puzzle));
	await page
		.getByRole("link", {
			name: new RegExp(`^Rompecabezas #${puzzle.id}(?!\\d)`),
		})
		.getByText(ARCHIVE_STATES.none)
		.waitFor();
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	const board = page.getByLabel("Tablero");
	await untilCount(
		board.getByRole("button"),
		16,
		"the replaced puzzle's board",
	);
	await solveAll(page, puzzle);
	const played = page
		.getByRole("dialog")
		.locator("div", { has: page.getByText("Jugados", { exact: true }) })
		.last()
		.locator("dd");
	await played.waitFor();
	expect(
		(await played.textContent()) === "1",
		`winning a replaced puzzle should count, got Jugados ${await played.textContent()}`,
	);
	console.log("✔ a replaced puzzle starts fresh and counts in the stats");
	await context.close();
}

/** An app left open overnight shows the new day's puzzle when the player comes back to it, without loading again. */
async function resumedAppJourney(browser: Browser) {
	const context = await browser.newContext({ viewport: PHONE });
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	const day = lastDay - 1;
	await page.clock.setFixedTime(noonOf(day));
	await page.goto(`${ORIGIN}${BASE}/`);
	await dailyHeading(page, todayId(day)).waitFor();
	await page.clock.setFixedTime(noonOf(day + 1));
	await comeBack(page);
	await dailyHeading(page, todayId(day + 1)).waitFor();
	console.log("✔ an app left open shows the next day's puzzle");
	await context.close();
}
