import type { Browser, Locator, Page } from "playwright";
import type { Puzzle } from "../../src/data/schema.ts";
import {
	type Month,
	monthName,
	monthOf,
	nextMonth,
} from "../../src/game/calendar.ts";
import { dateOf, dayOf, puzzlesOn } from "../../src/game/daily.ts";
import { BASE, servePages } from "../pages-server.ts";
import { openBrowser } from "../silent-browser.ts";
import {
	boxOf,
	expect,
	ORIGIN,
	PHONE,
	ROOT,
	sleep,
	until,
	untilCount,
	watched,
} from "./shared/basics.ts";
import {
	archiveList,
	calendarDay,
	dailyHeading,
	daySwitch,
	inMonth,
	untilFocused,
} from "./shared/calendar-and-archive.ts";
import { untilFocusOn } from "./shared/focus.ts";
import { pressed } from "./shared/game.ts";
import {
	dates,
	kidsPuzzles,
	lastDay,
	monthFileOf,
	noonOf,
	pathOf,
	playable,
	puzzle,
	puzzlesFor,
	savedGame,
	todayId,
} from "./shared/puzzles.ts";
import { newVisitor, visitorsOf } from "./shared/visitors.ts";

/** What `pnpm smoke changes` runs, in this order. */
export const JOURNEYS = [
	openAndCloseJourney,
	closeByLinkJourney,
	slideJourney,
	monthsJourney,
	goOnJourney,
	otherChangesJourney,
];

/** Where a named part of the page is while one page turns into the next: x, y, width and height, at the start and at the end. */
type Way = { from: number[]; to: number[] };
/** One change of page, as `recordChanges` saw it. */
interface SeenChange {
	type: string;
	/** What has a name of its own, from the back to the front, and the way that it goes. */
	parts: Record<string, Way>;
	/** How far aside the old board ends, and the new one begins. */
	boards: { old: number; new: number };
	/** Animations of the page itself, which a restored game should not start. */
	inGame: number;
	/** For how long the page stood still, and how long the animation takes after that, in milliseconds. */
	frozen: number;
	lasts: number;
	ready: boolean;
	over: boolean;
	error: string;
}
type ChangesWindow = {
	changes: SeenChange[];
	/** Stops every change of page at its start, until something ends it. */
	hold: boolean;
};

/** Runs in the page: writes down every change that is animated. */
function recordChanges() {
	const { changes } = Object.assign(window as unknown as ChangesWindow, {
		changes: [],
		hold: false,
	});
	const start = document.startViewTransition.bind(document);
	const now = () => Number(document.timeline.currentTime);
	const styleOf = (part: string) =>
		getComputedStyle(document.documentElement, `::view-transition-${part}`);
	const boxNow = (name: string) => {
		const { transform, width, height } = styleOf(`group(${name})`);
		const { e, f } = new DOMMatrix(transform);
		return [e, f, Number.parseFloat(width), Number.parseFloat(height)];
	};
	const asideNow = (part: string) => new DOMMatrix(styleOf(part).transform).e;
	document.startViewTransition = (options) => {
		const { types } = options as StartViewTransitionOptions;
		const began = now();
		const change: SeenChange = {
			type: [...(types ?? [])].join(" "),
			parts: {},
			boards: { old: 0, new: 0 },
			inGame: 0,
			frozen: 0,
			lasts: 0,
			ready: false,
			over: false,
			error: "",
		};
		changes.push(change);
		const transition = start(options);
		transition.updateCallbackDone.then(() => {
			change.frozen = now() - began;
		});
		transition.ready.then(
			() => {
				// It can become another one when the new page is there.
				change.type = [...transition.types].join(" ");
				const all = document.getAnimations();
				const pseudo = (animation: Animation) =>
					(animation.effect as KeyframeEffect).pseudoElement ?? "";
				const drawn = all.filter((a) => pseudo(a).startsWith("::view"));
				const names = new Set(
					drawn.map((a) => pseudo(a).match(/\((.*)\)/)?.[1] ?? ""),
				);
				change.inGame = all.filter((a) =>
					(a.effect as KeyframeEffect).target?.closest("main"),
				).length;
				const endOf = (a: Animation) =>
					Number(a.effect?.getComputedTiming().endTime);
				change.lasts = Math.max(...drawn.map(endOf));
				const at = (end: boolean) => {
					for (const a of drawn) a.currentTime = end ? endOf(a) - 0.01 : 0;
				};
				for (const a of drawn) a.pause();
				at(true);
				const to = [...names].map(boxNow);
				change.boards.old = asideNow("old(board)");
				at(false);
				change.boards.new = asideNow("new(board)");
				for (const [i, name] of [...names].entries())
					change.parts[name] = { from: boxNow(name), to: to[i] ?? [] };
				if (!(window as unknown as ChangesWindow).hold)
					for (const a of drawn) a.play();
				change.ready = true;
			},
			(error) => {
				change.error = error.name;
			},
		);
		transition.finished.then(() => {
			change.over = true;
		});
		return transition;
	};
}

/** Somebody who moves around the site with animations, on the last day with puzzles or another. */
async function traveller(
	newContext: Browser["newContext"],
	{
		options = {} as Parameters<Browser["newContext"]>[0],
		at = noonOf(lastDay),
		saved = [] as [string, string][],
		site = ORIGIN,
	} = {},
) {
	const context = await newContext({ viewport: PHONE, ...options });
	await context.addInitScript(recordChanges);
	await context.addInitScript(
		(entries) => {
			if (origin === "null") return;
			for (const [key, value] of entries)
				if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[
			["conexiones:tutorial", "true"],
			["conexiones:tutorial:kids", "true"],
			...saved,
		] as [string, string][],
	);
	const page = watched(await context.newPage());
	await page.clock.setSystemTime(at);
	const changes = () =>
		page.evaluate(() => (window as unknown as ChangesWindow).changes);
	let seen = 0;
	return {
		page,
		open: async (path: string) => {
			await page.goto(`${site}${BASE}${path}`);
			seen = 0;
		},
		/** The change of page since the last look, once it is over or, when it is held, at its start. */
		change: async (what: string, held = false) => {
			await until(
				page,
				(arg) => {
					const { changes } = window as unknown as ChangesWindow;
					const [seen, held] = JSON.parse(arg);
					return (
						changes.length > seen &&
						changes.every((c, i) => c.over || (held && i === seen && c.ready))
					);
				},
				`the animation ${what}`,
				JSON.stringify([seen, held]),
			);
			const all = await changes();
			const [change, ...more] = all.slice(seen);
			seen = all.length;
			expect(
				change &&
					more.length === 0 &&
					change.error === "" &&
					change.lasts <= 350,
				`there should be one animation of 350 ms at most ${what}, got ${JSON.stringify([change, ...more])}`,
			);
			return change;
		},
		/** Asserts that nothing has moved since the last look. */
		expectNone: async (what: string) => {
			// Longer than the router needs, so that one would have begun.
			await sleep(150);
			const more = (await changes()).slice(seen);
			expect(
				more.length === 0,
				`nothing should be animated ${what}, got ${more.map((c) => c.type)}`,
			);
		},
		hold: (hold: boolean) =>
			page.evaluate((hold) => {
				(window as unknown as ChangesWindow).hold = hold;
			}, hold),
		/** All the changes so far, once none is running: for a player who does not wait. */
		all: async () => {
			await until(
				page,
				() => (window as unknown as ChangesWindow).changes.every((c) => c.over),
				"every animation to end",
			);
			const all = await changes();
			seen = all.length;
			return all;
		},
		close: () => context.close(),
	};
}

/** In Chromium and in Safari's engine at once. */
async function inBothEngines(
	journey: (newContext: Browser["newContext"], engine: string) => Promise<void>,
): Promise<string> {
	const safari = await openBrowser("webkit");
	try {
		await Promise.all([
			journey(newVisitor, "Chromium"),
			journey(visitorsOf(safari), "WebKit"),
		]);
		return `WebKit ${safari.version()}`;
	} finally {
		await safari.close();
	}
}

function near(
	a: readonly number[] = [],
	b: readonly number[] = [],
	by = 1.5,
): boolean {
	return (
		a.length === b.length && a.every((n, i) => Math.abs(n - (b[i] ?? 0)) <= by)
	);
}

async function placeOf(locator: Locator): Promise<number[]> {
	const { x, y, width, height } = await boxOf(locator);
	return [x, y, width, height];
}

/** A day of either calendar, and a row of the archive, grow into their puzzle, and going back shrinks it into them, with the page and the focus where they were. */
async function openAndCloseJourney() {
	const today = puzzlesFor(lastDay);
	const [early] = inMonth(playable, monthOf(dateOf(lastDay)));
	const played = today[1] ?? puzzle;
	const kidsDay = kidsPuzzles.findLast((p) => dayOf(p.date) <= lastDay);
	expect(early, "the last month should have a puzzle");
	const version = await inBothEngines(async (newContext, engine) => {
		const visitor = await traveller(newContext, {
			saved: savedGame(played, "playing"),
		});
		const { page, open, change, expectNone } = visitor;
		const main = page.locator("main");
		const thereAndBack = async (
			from: Locator,
			path: string,
			what: string,
			look = async (_: SeenChange) => {},
		) => {
			await open(path);
			await from.waitFor();
			await sleep(300);
			await from.scrollIntoViewIfNeeded();
			const box = await placeOf(from);
			const y = await page.evaluate(() => scrollY);
			await from.click();
			const opened = await change(`from ${what} in ${engine}`);
			const { puzzle: grown } = opened.parts;
			expect(
				opened.type === "open" &&
					near(grown?.from, box) &&
					near(grown?.to, await placeOf(main)),
				`${what} should grow from ${box} into the page in ${engine}, got ${opened.type} ${JSON.stringify(grown)}`,
			);
			expect(
				opened.inGame === 0,
				`no tile should move in the page that opens from ${what} in ${engine}, got ${opened.inGame} animations`,
			);
			await look(opened);
			const page1 = await placeOf(main);
			await page.goBack();
			const closed = await change(`back to ${what} in ${engine}`);
			const { puzzle: shrunk } = closed.parts;
			expect(
				closed.type === "close" &&
					near(shrunk?.from, page1) &&
					near(shrunk?.to, box),
				`the puzzle should shrink into ${what} at ${box} in ${engine}, got ${closed.type} ${JSON.stringify(shrunk)}`,
			);
			expect(
				near(await placeOf(from), box) &&
					(await page.evaluate(() => scrollY)) === y,
				`the page should be where it was after going back to ${what} in ${engine}`,
			);
			await untilFocusOn(from, `after going back in ${engine}`);
			expect(
				(await page.locator('[style*="view-transition"]').count()) === 0,
				`no name should stay on ${what} in ${engine}`,
			);
		};
		const row = (p: Puzzle) =>
			archiveList(page).getByRole("link", {
				name: new RegExp(`#${p.id}(?!\\d)`),
			});
		await thereAndBack(
			calendarDay(page, early.date).getByRole("link"),
			"/archivo",
			"a day",
			async () => {
				await untilFocusOn(main.locator("h1"), `in the puzzle in ${engine}`);
				await page.keyboard.press("ArrowDown");
				await untilFocusOn(
					page.getByLabel("Tablero").locator("[data-word]").first(),
					`at the first arrow in ${engine}`,
				);
			},
		);
		await thereAndBack(row(played), "/archivo", "a row with a game");
		if (kidsDay)
			await thereAndBack(
				calendarDay(page, kidsDay.date).getByRole("link"),
				"/ninos/dias",
				"a day for children",
			);
		// After a look at another puzzle of the day, back is still the day.
		if (today.length > 1) {
			const day = calendarDay(page, dateOf(lastDay)).getByRole("link");
			await open("/archivo");
			await day.click();
			await change(`into today in ${engine}`);
			await daySwitch(page).getByRole("link").last().click();
			await change(`to its last puzzle in ${engine}`);
			await page.goBack();
			const { type, parts } = await change(`back from it in ${engine}`);
			expect(
				type === "close" && near(parts.puzzle?.to, await placeOf(day)),
				`the day's other puzzles should shrink into it too in ${engine}, got ${type}`,
			);
		}
		await page.getByRole("button", { name: "Fácil", exact: true }).click();
		await expectNone(`for another filter in ${engine}`);
		await visitor.close();

		// The end screen of a finished puzzle opens over what grows.
		const winner = await traveller(newContext, {
			saved: savedGame(played, "won"),
		});
		await winner.open("/archivo");
		await archiveList(winner.page)
			.getByRole("link", { name: new RegExp(`#${played.id}(?!\\d)`) })
			.click();
		const { type, parts } = await winner.change(`into a win in ${engine}`);
		expect(
			type === "open" && Object.keys(parts).at(-1) === "end-screen",
			`the end screen should be in front in ${engine}, got ${type} with ${Object.keys(parts)}`,
		);
		await winner.close();
	});
	console.log(
		`✔ days and rows grow into their puzzle and it shrinks back into them, also in Safari's engine (${version})`,
	);
}

/** Every link from a puzzle to the list of its section shrinks it into its day, or into its row where the day is not whole in sight, or only fades. The list opens where it always does, the focus is where it always is, and a list that the player comes back to stays where it was. */
async function closeByLinkJourney() {
	const SAFARI = { width: 390, height: 664 };
	const bar = (page: Page) =>
		page.getByRole("banner").getByRole("link", { name: /^(Archivo|Días)$/ });
	const inEnd = (page: Page) =>
		page.getByRole("dialog").getByRole("link", { name: "Archivo" });
	/** A month in which today is above the screen when the archive opens, and then in sight. */
	const early = dates.find((date) => Number(date.slice(8)) < 8);
	const late = dates.findLast(
		(date) =>
			monthOf(date) === monthOf(early ?? "") && Number(date.slice(8)) > 24,
	);
	expect(early && late, "a month should have puzzles at its start and its end");
	const [first] = puzzlesOn(playable, early);
	const [finished] = puzzlesOn(playable, late);
	expect(first && finished, "those days should have puzzles");
	const today = dateOf(lastDay);
	const isAway = (p: Puzzle) => monthOf(p.date) !== monthOf(today);
	const away = playable.find(isAway);
	const kidsToday = kidsPuzzles.findLast((p) => dayOf(p.date) <= lastDay);
	const kidsAway = kidsPuzzles.find((p) => p.date < today && isAway(p));
	interface Case {
		path: string;
		at: string;
		into: "day" | "row" | "nothing";
		link?: typeof bar;
		/** On a screen just so high that the archive opens on today's rows with today cut in half in the calendar. */
		cut?: boolean;
	}
	const day = (p: Puzzle | undefined, path = p && pathOf(p)): Case[] =>
		path ? [{ path, at: today, into: "day" }] : [];
	const cases: Case[] = [
		{ path: "/", at: late, into: "day" },
		{ path: "/", at: early, into: "row" },
		{ path: "/", at: early, into: "row", cut: true },
		{ path: pathOf(first), at: late, into: "nothing" },
		{ path: pathOf(finished), at: late, into: "day", link: inEnd },
		...day(away),
		...day(kidsToday, "/ninos"),
		...day(kidsAway),
	];
	const version = await inBothEngines(async (newContext, engine) => {
		const heightThatCuts = async (at: string) => {
			const { page, open, close } = await traveller(newContext, {
				at: noonOf(dayOf(at)),
			});
			await open("/archivo");
			const rows = page.locator(`div:has(> #day-${at})`);
			await rows.waitFor();
			const [, top = 0, , height = 0] = await placeOf(rows);
			const [, day = 0, , half = 0] = await placeOf(calendarDay(page, at));
			await close();
			// The archive leaves 16 px under today's rows.
			return Math.round(top + height + 16 - (day + half / 2));
		};
		const close = async ({ path, at, into, link = bar, cut }: Case) => {
			const what = `from ${path} on ${at}${cut ? ", cut in half," : ""} in ${engine}`;
			const viewport = {
				...SAFARI,
				...(cut ? { height: await heightThatCuts(at) } : {}),
			};
			const visitor = await traveller(newContext, {
				at: noonOf(dayOf(at)),
				options: { viewport },
				saved: savedGame(finished, link === inEnd ? "won" : "playing"),
			});
			const { page, open, change } = visitor;
			await open(path);
			const game = page.locator("main [data-day]");
			const { day = "", puzzle: number } = await game.evaluate((el) => ({
				...(el as HTMLElement).dataset,
			}));
			await link(page).waitFor();
			const from = await placeOf(page.locator("main"));
			await link(page).click();
			const { type, parts } = await change(what);
			if (into === "nothing")
				expect(type === "fade", `it should only fade ${what}, got ${type}`);
			else {
				const target =
					into === "day"
						? calendarDay(page, day).getByRole("link")
						: archiveList(page).locator(`a[href$="/rompecabezas/${number}"]`);
				const box = await placeOf(target);
				const [, top = 0, , height = 0] = box;
				expect(
					type === "close" &&
						near(parts.puzzle?.from, from) &&
						near(parts.puzzle?.to, box) &&
						top >= 0 &&
						top + height <= viewport.height,
					`the puzzle should shrink into its ${into} at ${box} ${what}, got ${type} ${JSON.stringify(parts.puzzle)}`,
				);
			}
			const todays = page.locator(`div:has(> #day-${at})`);
			if ((await todays.count()) > 0) {
				const [, top = 0, , height = 0] = await placeOf(todays);
				expect(
					top >= 0 && top + height <= viewport.height,
					`today's rows should all be in sight ${what}, got ${top} to ${top + height}`,
				);
			}
			if (cut) {
				const [, top = 0, , height = 0] = await placeOf(calendarDay(page, at));
				expect(
					top < 0 && top + height > 0,
					`the day should be cut by the top of the screen ${what}, got ${top} to ${top + height}`,
				);
			}
			if (link === inEnd) {
				await untilFocusOn(page.locator("main h1"), what);
				await page.keyboard.press("ArrowRight");
				await untilFocusOn(
					page.locator(
						'[data-date][tabindex="0"], [data-date] a[tabindex="0"]',
					),
					`at the first arrow ${what}`,
				);
			} else
				await untilFocusOn(
					// On a Mac, WebKit does not focus a link that is clicked. On Linux it does.
					engine === "WebKit" && process.platform === "darwin"
						? page.locator("main h1")
						: link(page),
					what,
				);

			// The list stays where it was, with neither the day nor the row in sight.
			if (path === "/" && into === "day") {
				await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
				await sleep(200);
				const left = await page.evaluate(() => scrollY);
				await page.goBack();
				await change(`back to the puzzle ${what}`);
				await page.goForward();
				const again = await change(`forward to the list ${what}`);
				const y = await page.evaluate(() => scrollY);
				expect(
					again.type === "fade" && Math.abs(y - left) <= 1,
					`the list should come back at ${left} with a fade ${what}, got ${again.type} at ${y}`,
				);
			}
			await visitor.close();
		};
		await Promise.all(cases.map(close));
	});
	console.log(
		`✔ every link to the archive or the days shrinks the puzzle into its day or its row, and moves no page, also in Safari's engine (${version})`,
	);
}

/** The day with the most puzzles, on a page that has not been scrolled. */
function fullestDay(): Puzzle[] {
	const [date] = [...dates].sort(
		(a, b) => puzzlesFor(dayOf(b)).length - puzzlesFor(dayOf(a)).length,
	);
	return puzzlesFor(dayOf(date as string));
}

/** From one of the day's puzzles to another the boards slide, to the side where the row has it, and nothing above them does. */
async function slideJourney() {
	const day = fullestDay();
	const [first, second] = day;
	const last = day.at(-1);
	if (!first || !second || !last) return;
	const version = await inBothEngines(async (newContext, engine) => {
		const visitor = await traveller(newContext, {
			at: noonOf(dayOf(first.date)),
			saved: savedGame(first, "won"),
		});
		const { page, open, change } = visitor;
		const links = daySwitch(page).getByRole("link");
		const go = async (
			link: Locator,
			to: Puzzle,
			expected: "later" | "earlier",
		) => {
			const what = `to #${to.id} in ${engine}`;
			await link.click();
			const { type, parts, boards, inGame } = await change(what);
			const side = expected === "later" ? 1 : -1;
			expect(
				type === expected &&
					Math.sign(boards.new) === side &&
					Math.sign(boards.old) === -side,
				`the boards should go by ${expected} ${what}, got ${type} ${JSON.stringify(boards)}`,
			);
			for (const name of ["bar", "about", "day"])
				expect(
					near(parts[name]?.from, parts[name]?.to, 0.5),
					`${name} should stay still ${what}, got ${JSON.stringify(parts[name])}`,
				);
			// In the middle of its line, it makes room for a wider mark next to it.
			const { title, number, current } = parts;
			for (const part of [title, number])
				expect(
					part &&
						part.from[1] === part.to[1] &&
						Math.abs((part.from[0] ?? 0) - (part.to[0] ?? 0)) < 40,
					`the title should not slide ${what}, got ${JSON.stringify(part)}`,
				);
			const place = await placeOf(links.nth(day.indexOf(to)));
			expect(
				near(current?.to, place, 2.5) && !near(current?.from, place, 2.5),
				`the mark should go to the current type ${what}, got ${JSON.stringify(current)} for ${place}`,
			);
			expect(inGame === 0, `no tile should move by itself ${what}`);
			await dailyHeading(page, to.id).waitFor();
			await untilFocused(page, to, what);
		};
		await open(`/rompecabezas/${first.id}`);
		// Off the end screen, which goes first.
		await go(
			page.getByRole("dialog").getByRole("link", { name: /^Siguiente: / }),
			second,
			"later",
		);
		await open(`/?numero=${second.id}`);
		await links.first().waitFor();
		await go(links.last(), last, "later");
		await go(links.nth(1), second, "earlier");
		await visitor.close();
	});
	console.log(
		`✔ a day's puzzles slide past under a title that stays, also in Safari's engine (${version})`,
	);
}

/** Another month of either calendar comes from its side, under a name and between buttons that stay. What is below goes to its new place, and the page does not scroll. No tap is lost on the way. */
async function monthsJourney() {
	const newest = monthOf(dateOf(lastDay));
	/** The archive goes on to the current month: these are there, without puzzles. */
	const next = nextMonth(newest);
	const last = nextMonth(nextMonth(next));
	const kidsNewest = monthOf(
		kidsPuzzles
			.map(({ date }) => date)
			.sort()
			.at(-1) ?? "",
	);
	const at = noonOf(dayOf(`${last}-15`));
	const version = await inBothEngines(async (newContext, engine) => {
		const nameOf = (page: Page) => page.locator("#calendar-month");
		const step = (page: Page, by: 1 | -1) =>
			page.getByRole("button", {
				name: by === 1 ? "Mes siguiente" : "Mes anterior",
			});
		const expectMonth = (page: Page, month: Month, what: string) =>
			until(
				page,
				(arg) => {
					const [name, month] = JSON.parse(arg);
					return (
						document.querySelector("#calendar-month")?.textContent === name &&
						new URL(location.href).searchParams.get("mes") === month
					);
				},
				`${month} ${what}`,
				JSON.stringify([monthName(month), month]),
			);

		/** There and back between two months, with the buttons and with the keys. */
		const look = async (path: string, earlier: Month, below: string[]) => {
			const later = nextMonth(earlier);
			const { page, open, change, close } = await traveller(newContext, { at });
			const parts: Record<string, Locator> = {
				mark: nameOf(page),
				back: step(page, -1),
				on: step(page, 1),
				legend: page
					.getByRole("list", { name: "Lo que dice cada marca" })
					.locator(".."),
				about: page.locator("#open-puzzles").locator(".."),
				filters: page.locator("main fieldset"),
				list: page.locator("main section[aria-labelledby=open-puzzles]"),
			};
			const places = async () => {
				const all: Record<string, number[]> = {
					page: [await page.evaluate(() => scrollY)],
				};
				for (const name of ["mark", "back", "on", ...below])
					all[name] = await placeOf(parts[name] as Locator);
				return all;
			};
			const go = async (
				by: 1 | -1,
				how: string,
				press: () => Promise<unknown>,
				focus?: string,
			) => {
				const what = `with ${how} on ${path} in ${engine}`;
				const before = await places();
				await press();
				const { type, parts: ways, boards } = await change(what);
				expect(
					type === (by === 1 ? "later" : "earlier") &&
						Math.sign(boards.new) === by &&
						Math.sign(boards.old) === -by,
					`the days should come from their side ${what}, got ${type} ${JSON.stringify(boards)}`,
				);
				await expectMonth(page, by === 1 ? later : earlier, what);
				const after = await places();
				for (const name of ["mark", "back", "on", "page"])
					expect(
						near(before[name], after[name], 0.5),
						`${name} should stay where it was ${what}, got ${before[name]} and ${after[name]}`,
					);
				for (const name of ["mark", ...below])
					expect(
						near(ways[name]?.from, before[name]) &&
							near(ways[name]?.to, after[name]),
						`${name} should go from ${before[name]} to ${after[name]} ${what}, got ${JSON.stringify(ways[name])}`,
					);
				if (focus)
					await untilFocusOn(page.locator(`[data-date="${focus}"]`), what);
			};
			await open(`${path}?mes=${earlier}`);
			await nameOf(page).waitFor();
			await page.evaluate(() => scrollTo(0, 40));
			await go(1, "the button", () => step(page, 1).click());
			await go(-1, "the button", () => step(page, -1).click());
			const lastDate = dateOf(dayOf(`${later}-01`) - 1);
			await page
				.locator(`[data-date="${lastDate}"]`)
				.evaluate((day) => (day as HTMLElement).focus({ preventScroll: true }));
			const key = (name: string) => () => page.keyboard.press(name);
			await go(1, "→", key("ArrowRight"), `${later}-01`);
			await go(-1, "←", key("ArrowLeft"), lastDate);
			await go(1, "→", key("ArrowRight"), `${later}-01`);
			await go(-1, "RePág", key("PageUp"), `${earlier}-01`);
			await go(1, "AvPág", key("PageDown"), `${later}-01`);
			await close();
		};

		const quick = async () => {
			const { page, open, change, hold, all, close } = await traveller(
				newContext,
				{ at },
			);
			const what = `after quick taps in ${engine}`;
			await open(`/archivo?mes=${newest}`);
			const [on, back] = await Promise.all(
				([1, -1] as const).map(async (by) => {
					const { x, y, width, height } = await boxOf(step(page, by));
					return () => page.mouse.click(x + width / 2, y + height / 2);
				}),
			);
			if (!on || !back) return;
			for (const tap of [on, on, on]) await tap();
			await expectMonth(page, last, what);
			const errors = (await all()).flatMap(({ error }) => error || []);
			expect(
				errors.every((error) => error === "AbortError"),
				`quick taps should only cut animations short ${what}, got ${errors}`,
			);
			// In the middle of an animation, a tap and then a key.
			await hold(true);
			await back();
			await change(`that is held in ${engine}`, true);
			await back();
			await expectMonth(page, next, `after a tap in ${engine}`);
			await page.locator(`[data-date="${next}-01"]`).focus();
			await page.keyboard.press("ArrowLeft");
			await expectMonth(page, newest, `after a key in ${engine}`);
			await untilFocusOn(
				page.locator(`[data-date="${dateOf(lastDay)}"]`),
				`after a key in an animation in ${engine}`,
			);
			await close();
		};
		await Promise.all([
			look("/archivo", newest, ["legend", "about", "filters", "list"]),
			look("/ninos/dias", nextMonth(kidsNewest, -1), ["legend"]),
			quick(),
		]);
	});
	console.log(
		`✔ the months of both calendars slide past under a name that stays, and no tap is lost, also in Safari's engine (${version})`,
	);
}

/** The first tap or key ends an animation and does what it always does; whoever taps through a day's puzzles ends on the last one. */
async function goOnJourney() {
	const day = fullestDay();
	const [first, second] = day;
	const last = day.at(-1);
	if (!first || !second || !last) return;
	const version = await inBothEngines(async (newContext, engine) => {
		for (const hasTouch of [false, true]) {
			const by = `with a ${hasTouch ? "finger" : "mouse"} in ${engine}`;
			const visitor = await traveller(newContext, {
				at: noonOf(dayOf(first.date)),
				options: { hasTouch },
			});
			const { page, open, change, hold, all } = visitor;
			const links = daySwitch(page).getByRole("link");
			const tiles = page.getByLabel("Tablero").locator("[data-word]");
			/** Where it is, without waiting for it to stand still or be free. */
			const pressAt = ([x = 0, y = 0, width = 0, height = 0]: number[]) => {
				const at = [x + width / 2, y + height / 2] as const;
				return hasTouch ? page.touchscreen.tap(...at) : page.mouse.click(...at);
			};
			const press = async (target: Locator) => pressAt(await placeOf(target));
			const ended = (what: string) =>
				until(
					page,
					() =>
						(window as unknown as ChangesWindow).changes.every((c) => c.over),
					`${what} to end the animation ${by}`,
				);
			await open("/");
			await links.first().waitFor();
			await hold(true);
			await press(links.nth(1));
			await change(`that is held ${by}`, true);
			await press(tiles.nth(5));
			await ended("a tap on a tile");
			await untilCount(pressed(page.getByLabel("Tablero")), 1, "the tap");
			expect(
				(await tiles.nth(5).getAttribute("aria-pressed")) === "true",
				`the tile under it should get the tap ${by}`,
			);
			await press(links.last());
			await change(`that is held again ${by}`, true);
			await press(links.first());
			await change(`after a tap on a link in another ${by}`, true);
			await dailyHeading(page, first.id).waitFor();
			await page.keyboard.press("ArrowDown");
			await ended("a key");
			await untilFocusOn(tiles.first(), `after a key in an animation ${by}`);
			await press(links.nth(1));
			await change(`before the menu ${by}`, true);
			await press(page.getByRole("button", { name: "Menú" }));
			await page.getByRole("menu").waitFor();
			await page.keyboard.press("Escape");

			// Nobody waits for the animation before the next tap. WebKit makes no click of a press on what is gone at the release, with or without animations, and this mouse is quicker than any hand: it waits for the page.
			await hold(false);
			const places = await Promise.all((await links.all()).map(placeOf));
			for (const p of [...day, first, last]) {
				await pressAt(places[day.indexOf(p)] ?? []);
				if (!hasTouch) await dailyHeading(page, p.id).waitFor();
			}
			await dailyHeading(page, last.id).waitFor();
			const errors = (await all()).flatMap(({ error }) => error || []);
			expect(
				errors.every((error) => error === "AbortError"),
				`quick taps should only cut animations short ${by}, got ${errors}`,
			);
			await sleep(200);
			expect(
				(await dailyHeading(page, last.id).count()) === 1 &&
					new URL(page.url()).searchParams.get("numero") === String(last.id),
				`quick taps should end on the last one ${by}, got ${page.url()}`,
			);
			await visitor.close();
		}
	});
	console.log(
		`✔ no tap or key waits for an animation or is lost in it, also in Safari's engine (${version})`,
	);
}

/** What only fades, and when nothing moves: asked for less motion, after a swipe that the browser has animated itself, in a browser without this, and while a month is on its way. */
async function otherChangesJourney() {
	const away = playable.find(
		(p) => monthOf(p.date) !== monthOf(dateOf(lastDay)),
	);
	const version = await inBothEngines(async (newContext, engine) => {
		const still = async (
			what: string,
			options: Parameters<Browser["newContext"]>[0],
			prepare: () => void = () => {},
		) => {
			const { page, open, expectNone, close } = await traveller(newContext, {
				options,
			});
			await page.addInitScript(prepare);
			await open("/archivo");
			for (const name of ["Mes anterior", "Mes siguiente"])
				await page.getByRole("button", { name }).click();
			await calendarDay(page, dateOf(lastDay)).getByRole("link").click();
			await dailyHeading(page, todayId(lastDay)).waitFor();
			await daySwitch(page).getByRole("link").last().click();
			await dailyHeading(page, puzzlesFor(lastDay).at(-1)?.id).waitFor();
			await page.goBack();
			await archiveList(page).waitFor();
			await expectNone(`${what} in ${engine}`);
			await close();
		};
		const fades = async () => {
			const { page, open, change, expectNone, close } =
				await traveller(newContext);
			await open("/");
			await daySwitch(page).waitFor();
			const bar = page.getByRole("banner");
			await bar.getByRole("link", { name: "Niños" }).click();
			const { type, parts } = await change(`to the kids section in ${engine}`);
			expect(
				type === "fade" && near(parts.bar?.from, parts.bar?.to, 0.5),
				`the top bar should stay still in a fade in ${engine}, got ${type} ${JSON.stringify(parts.bar)}`,
			);
			await page.goBack();
			await change(`back from it in ${engine}`);
			await bar.getByRole("link", { name: "Archivo" }).click();
			await change(`to the archive in ${engine}`);
			await calendarDay(page, dateOf(lastDay)).getByRole("link").click();
			await change(`into a day in ${engine}`);
			// Safari has already moved the page under the finger.
			await page.evaluate(() =>
				Object.defineProperty(
					PopStateEvent.prototype,
					"hasUAVisualTransition",
					{
						get: () => true,
					},
				),
			);
			await page.goBack();
			await archiveList(page).waitFor();
			await expectNone(`after a swipe back in ${engine}`);
			await calendarDay(page, dateOf(lastDay)).getByRole("link").click();
			expect(
				(await change(`after the swipe in ${engine}`)).type === "open",
				`a tap after a swipe should open the day again in ${engine}`,
			);
			await close();
		};
		const late = async () => {
			if (!away) return;
			const pages = await servePages(ROOT, 0);
			const { page, open, change, expectNone, close } = await traveller(
				newContext,
				{ site: pages.origin },
			);
			await open(`/archivo?mes=${monthOf(away.date)}`);
			await archiveList(page).getByRole("link").first().waitFor();
			// Not from what this page has: a page of its own, which only knows the last month.
			await open("/archivo");
			pages.sticks = (file) => file.includes(`/${monthFileOf(away)}-`);
			pages.network = "stuck";
			await page.route(new RegExp(`/${monthFileOf(away)}-`), (route) =>
				route.continue(),
			);
			const back = page.getByRole("button", { name: "Mes anterior" });
			const day = calendarDay(page, away.date).getByRole("link");
			while ((await day.count()) === 0) {
				await back.click();
				const { type, frozen } = await change(`to a late month in ${engine}`);
				expect(
					type === "earlier" && frozen < 500,
					`the calendar should not stand still for a month in ${engine}, got ${type} after ${frozen} ms`,
				);
			}
			await day.click();
			await expectNone(`while the month is on its way in ${engine}`);
			const { type, frozen } = await change(`without the month in ${engine}`);
			expect(
				type === "open" && frozen < 500,
				`the page should not stand still for a month in ${engine}, got ${type} after ${frozen} ms`,
			);
			pages.network = "up";
			await page.getByLabel("Tablero").locator("[data-word]").first().waitFor();
			await expectNone(`when the month comes in ${engine}`);
			await close();
			pages.close();
		};
		await Promise.all([
			fades(),
			late(),
			still("for less motion", { reducedMotion: "reduce" }),
			still("in a browser without it", {}, () => {
				CSS.supports = () => false;
			}),
		]);
	});
	console.log(
		`✔ other pages fade, and nothing moves when it should not, also in Safari's engine (${version})`,
	);
}
