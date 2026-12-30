import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGame } from "~/game/engine";
import { testPuzzle } from "~/game/fixtures";
import { countFinish, countStart, isCounted, setCounted } from "./page";

const SITE = "https://ernestor.github.io/conexiones/";
const fetch = vi.fn();
const sent = () =>
	fetch.mock.calls.map(([url]) => new URL(url).searchParams.get("p"));

/** A browser at an address; `driven` when a script holds the wheel, `framed` when the page is inside another one. */
function browser({ at = SITE, driven = false, framed = false } = {}) {
	const kept = new Map<string, string>();
	vi.stubGlobal("location", new URL(at));
	const self = {};
	vi.stubGlobal("window", { self, top: framed ? {} : self });
	vi.stubGlobal("navigator", { webdriver: driven });
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => kept.set(key, value),
		removeItem: (key: string) => kept.delete(key),
	});
	return kept;
}

beforeEach(() => {
	fetch.mockReset().mockResolvedValue(undefined);
	vi.stubGlobal("fetch", fetch);
	browser();
});
afterEach(() => void vi.unstubAllGlobals());

describe("a count", () => {
	it("goes out from the published site, without cookies", () => {
		countStart(testPuzzle);
		expect(sent()).toEqual(["play", "easy-started"]);
		expect(fetch.mock.calls[0]?.[1]).toEqual({
			method: "POST",
			mode: "no-cors",
			credentials: "omit",
			keepalive: true,
		});
	});

	it.each([SITE.slice(0, -1), `${SITE}?numero=12`, `${SITE}rompecabezas/12`])(
		"goes out from %s",
		(at) => {
			browser({ at });
			countStart(testPuzzle);
			expect(sent()).toHaveLength(2);
		},
	);

	it.each([
		"http://localhost:3000/conexiones/",
		"http://127.0.0.1:4173/conexiones/",
		"http://ernestor.github.io/conexiones/",
		"https://somebody.github.io/conexiones/",
		"https://ernestor.github.io/",
		"https://ernestor.github.io/conexiones-2/",
		"https://ernestor.github.io/otro/conexiones/",
	])("never goes out from %s", (at) => {
		browser({ at });
		countStart(testPuzzle);
		expect(sent()).toEqual([]);
	});

	it("never goes out from inside somebody else's page", () => {
		browser({ framed: true });
		countStart(testPuzzle);
		expect(sent()).toEqual([]);
	});

	it("never goes out from a browser that a script drives, not even on the published site", () => {
		browser({ driven: true });
		countStart(testPuzzle);
		expect(sent()).toEqual([]);
	});

	it("is lost without a word when it does not get there", async () => {
		fetch.mockRejectedValue(new TypeError("Failed to fetch"));
		expect(() => countStart(testPuzzle)).not.toThrow();
		fetch.mockImplementation(() => {
			throw new Error("an ad blocker");
		});
		expect(() => countStart(testPuzzle)).not.toThrow();
		// A rejection that nobody handles would fail the run.
		await new Promise((resolve) => setTimeout(resolve));
	});

	it("does not end a game that goes on", () => {
		countFinish(createGame(testPuzzle));
		expect(sent()).toEqual([]);
	});
});

describe("a device that is left out", () => {
	it("sends nothing until it is taken back in, under GoatCounter's own key", () => {
		const kept = browser();
		expect(isCounted()).toBe(true);
		setCounted(false);
		expect(isCounted()).toBe(false);
		expect([...kept]).toEqual([["skipgc", "t"]]);
		countStart(testPuzzle);
		expect(sent()).toEqual([]);
		setCounted(true);
		expect([...kept]).toEqual([]);
		countStart(testPuzzle);
		expect(sent()).toHaveLength(2);
	});

	it("goes on counting where nothing can be kept", () => {
		vi.stubGlobal("localStorage", undefined);
		expect(() => setCounted(false)).not.toThrow();
		expect(isCounted()).toBe(true);
	});
});
