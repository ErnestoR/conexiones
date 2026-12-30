import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasFailedBefore, isInKids, reloadAfter, watchErrors } from "./trouble";

/** Whether the player is told. */
const tell = vi.hoisted(() => vi.fn());
vi.mock("./setting", () => ({ setting: () => ({ set: tell }) }));

const session = new Map<string, string>();
const reload = vi.fn();
let page: EventTarget;

/** An error of our own code, unless it says where else. */
const failed = (
	message: string,
	file = new URL("./Game.tsx", import.meta.url).href,
) => Object.assign(new Error(message), { stack: `at tap (${file}:1:1)` });
const onPage = (error: Error, filename = "") =>
	page.dispatchEvent(
		Object.assign(new Event("error"), { error, filename }) as Event,
	);
const inPromise = (reason: unknown) =>
	page.dispatchEvent(
		Object.assign(new Event("unhandledrejection"), { reason }),
	);

beforeEach(() => {
	session.clear();
	tell.mockClear();
	reload.mockClear();
	page = new EventTarget();
	vi.stubGlobal("window", page);
	vi.stubGlobal("location", { pathname: "/", reload });
	vi.stubGlobal("sessionStorage", {
		getItem: (key: string) => session.get(key) ?? null,
		setItem: (key: string, value: string) => session.set(key, value),
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe("an error that React does not see", () => {
	it("is told once, after a tap or in a promise", () => {
		const stop = watchErrors();
		onPage(failed("a"));
		onPage(failed("a"));
		expect(tell.mock.calls).toEqual([[true]]);
		inPromise(failed("b"));
		inPromise(failed("b"));
		expect(tell).toHaveBeenCalledTimes(2);
		stop();
		onPage(failed("c"));
		expect(tell).toHaveBeenCalledTimes(2);
	});

	it("is not told when it is of an extension, or of nobody", () => {
		watchErrors();
		const theirs = "chrome-extension://abc/content.js";
		onPage(failed("a", theirs), theirs);
		inPromise(failed("b", theirs));
		inPromise(undefined);
		inPromise("stopped");
		expect(tell).not.toHaveBeenCalled();
	});

	it("is not told when React has only drawn the page again", () => {
		watchErrors();
		onPage(failed("Minified React error #418; visit https://react.dev"));
		onPage(failed("Minified React error #520; visit https://react.dev"));
		expect(tell).not.toHaveBeenCalled();
		onPage(failed("Minified React error #185; visit https://react.dev"));
		expect(tell).toHaveBeenCalledTimes(1);
	});
});

describe("loading the page again after an error", () => {
	it("knows the same error on the same page, and no other", () => {
		expect(hasFailedBefore(failed("a"))).toBe(false);
		reloadAfter(failed("a"));
		expect(reload).toHaveBeenCalledTimes(1);
		expect(hasFailedBefore(failed("a"))).toBe(true);
		expect(hasFailedBefore(failed("b"))).toBe(false);
		vi.stubGlobal("location", { pathname: "/archivo", reload });
		expect(hasFailedBefore(failed("a"))).toBe(false);
	});

	it("works when nothing can be saved", () => {
		vi.stubGlobal("sessionStorage", undefined);
		reloadAfter(failed("a"));
		expect(reload).toHaveBeenCalledTimes(1);
		expect(hasFailedBefore(failed("a"))).toBe(false);
	});
});

it.each([
	["/ninos", true],
	["/ninos/", true],
	["/ninos/12", true],
	["/", false],
	["/archivo", false],
	["/ninosos", false],
])("%s is in the kids section: %s", (pathname, kids) => {
	vi.stubGlobal("location", { pathname });
	expect(isInKids()).toBe(kids);
});
