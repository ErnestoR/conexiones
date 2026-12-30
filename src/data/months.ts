import type { MonthFile, Puzzle } from "./schema";

/**
 * What is in the puzzles. Each month is a file of its own, and its kids puzzles
 * another, that a page asks for when it needs it. Their names have a hash, so
 * a page gets the puzzles of the same build that it runs, or none.
 */
const urls = import.meta.glob<string>("../assets/puzzles/*-*.json", {
	eager: true,
	query: "?url",
	import: "default",
});

/** Undefined for a month without puzzles. */
export function urlOf(file: MonthFile): string | undefined {
	return urls[`../assets/puzzles/${file}.json`];
}

/** Puzzles by number. */
export type Contents = ReadonlyMap<number, Puzzle>;

/** After this the connection is taken for dead. A month is about 65 KB. */
const GIVE_UP_MS = 30_000;

const arrived = new Map<MonthFile, Contents>();
const coming = new Map<MonthFile, Promise<Contents>>();
/** They did not arrive the last time, and the browser may have kept the wrong answer. */
const lost = new Set<MonthFile>();

/** A file that has been asked for, and a way to give up on it. */
interface Asked {
	url: string;
	answer: Promise<Response>;
	stop: AbortController;
}

declare global {
	interface Window {
		/** What a page asked for before its scripts were here (`ask`), until they take it over. */
		earlyMonth?: Asked;
	}
}

function request(url: string, cache: RequestCache): Asked {
	const stop = new AbortController();
	return { url, stop, answer: fetch(url, { cache, signal: stop.signal }) };
}

/** Only once: when it fails, the next try is a new one. */
function takeEarly(url: string): Asked | undefined {
	const early = window.earlyMonth;
	if (early?.url !== url) return undefined;
	window.earlyMonth = undefined;
	return early;
}

async function download(file: MonthFile): Promise<Contents> {
	const url = urlOf(file);
	if (!url) return new Map();
	const { answer, stop } =
		takeEarly(url) ?? request(url, lost.has(file) ? "reload" : "default");
	const timer = setTimeout(() => stop.abort(), GIVE_UP_MS);
	try {
		const response = await answer;
		if (!response.ok) throw new Error(`${file}: ${response.status}`);
		const puzzles = (await response.json()) as readonly Puzzle[];
		return new Map(puzzles.map((puzzle) => [puzzle.id, puzzle]));
	} finally {
		clearTimeout(timer);
	}
}

/** The puzzles of a file, if they are here already. */
export function monthNow(file: MonthFile): Contents | undefined {
	return arrived.get(file);
}

/** Brings a file's puzzles, once. Rejects when they do not arrive; the next call tries again. */
export function loadMonth(file: MonthFile): Promise<Contents> {
	const before = coming.get(file);
	if (before) return before;
	const run = download(file).then(
		(contents) => {
			arrived.set(file, contents);
			return contents;
		},
		(error) => {
			coming.delete(file);
			lost.add(file);
			throw error;
		},
	);
	coming.set(file, run);
	return run;
}

/** Brings what may be needed next. When it does not arrive nobody is told: whoever needs it asks again. */
export async function fetchEarly(file: MonthFile): Promise<void> {
	await loadMonth(file).catch(() => undefined);
}

/** How long a link waits, on the page where it is, for the puzzles that it opens. */
const STAY_MS = 1000;

/**
 * For the loader of a route: the page before it stays until the puzzles are
 * here, but not for long. After that `WithPuzzles` shows that they are coming,
 * or that they did not. The router has a placeholder for this too, and keeps it
 * for 0.8 s even when the file is on the device. A page that is being built
 * waits for nothing.
 */
export async function untilMonth(file: MonthFile | undefined): Promise<void> {
	if (!file || monthNow(file) || typeof document === "undefined") return;
	await Promise.race([
		fetchEarly(file),
		new Promise((resolve) => setTimeout(resolve, STAY_MS)),
	]);
}

/**
 * Asks for a file in a built page, before its first script arrives, and keeps
 * the answer for `download`. Not with a preload link: WebKit asks for the file
 * again when the script does. What fails before that is as if nobody had asked.
 */
const ask = `function(u,e){
e={url:u,stop:new AbortController};e.answer=fetch(u,{signal:e.stop.signal});window.earlyMonth=e;
e.answer.catch(function(){if(window.earlyMonth==e)window.earlyMonth=void 0})}`;

/** As a URL, for an async script: React puts the stylesheet before an inline one, which would wait for it in every browser, not only in WebKit. */
const asUrl = (script: string) =>
	`data:text/javascript,${encodeURIComponent(script)}`;

/** The head script of a puzzle's built page, so that its month comes along with the other scripts. In the browser the loader asks for it. */
export function monthScripts(file: MonthFile | undefined) {
	const url = file && urlOf(file);
	if (!import.meta.env.SSR || !url) return [];
	return [{ async: true, src: asUrl(`(${ask})(${JSON.stringify(url)})`) }];
}

/** Every month of a section, from the first. */
function monthsOf(section: "puzzles" | "kids"): [string, string][] {
	return Object.entries(urls)
		.map(([path, url]): [string, string] => [
			path.replace(/^.*\/|\.json$/g, ""),
			url,
		])
		.filter(([name]) => name.startsWith(section))
		.map(([name, url]): [string, string] => [name.slice(-7), url])
		.sort();
}

/**
 * The same for the pages that open on the current day. They are built without
 * knowing which one, so this runs in the page, before its first script arrives:
 * this month's puzzles or, while it has none, the ones before. A calendar with a
 * month in its URL waits for its script.
 */
export const askForTheMonth = asUrl(`(function(m,d,u){
m={"":0,archivo:0,ninos:1,"ninos/dias":1}[location.pathname.slice(${import.meta.env.BASE_URL.length}).replace(/\\/$/,"")];
if(m==null||/[?&]mes=/.test(location.search))return;
m=${JSON.stringify([monthsOf("puzzles"), monthsOf("kids")])}[m];
d=new Date;d=d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2);
m.forEach(function(f){if(f[0]<=d)u=f[1]});
if(u)(${ask})(u)
})()`);
