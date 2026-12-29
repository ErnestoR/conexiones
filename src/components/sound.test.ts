import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** What each win sound that was opened did, in order. */
let opened: string[][];
vi.mock("./winSound", () => ({
	openWinSound: () => {
		const log: string[] = [];
		opened.push(log);
		return { play: () => log.push("play"), stop: () => log.push("stop") };
	},
}));

const saved = new Map<string, string>();
/** Per tab, in the order in which they were opened: what the browser calls when another tab saves something. */
let onStorage: (() => void)[];

/** The module as a page that has just loaded gets it: only what is saved is left. */
function load() {
	vi.resetModules();
	return import("./sound");
}

beforeEach(() => {
	opened = [];
	onStorage = [];
	saved.clear();
	vi.stubGlobal("window", {
		addEventListener: (type: string, listener: () => void) => {
			if (type === "storage") onStorage.push(listener);
		},
		localStorage: {
			getItem: (key: string) => saved.get(key) ?? null,
			setItem: (key: string, value: string) => saved.set(key, value),
		},
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe("the sound setting", () => {
	it("is on at first, and each tap turns it over", async () => {
		const sound = await load();
		expect(sound.isSoundOn()).toBe(true);
		sound.toggleSound();
		expect(sound.isSoundOn()).toBe(false);
		sound.toggleSound();
		expect(sound.isSoundOn()).toBe(true);
	});

	it("is still what the player chose after a reload", async () => {
		(await load()).toggleSound();
		expect((await load()).isSoundOn()).toBe(false);
		(await load()).toggleSound();
		expect((await load()).isSoundOn()).toBe(true);
	});

	it("follows a change in another tab, without a reload", async () => {
		const tab = await load();
		const other = await load();
		expect(other.isSoundOn()).toBe(true);
		tab.toggleSound();
		onStorage[1]?.();
		expect(other.isSoundOn()).toBe(false);
		other.toggleSound();
		onStorage[0]?.();
		expect(tab.isSoundOn()).toBe(true);
		// Only the tab that was tapped plays the sample.
		expect(opened).toEqual([["play"]]);
	});

	it("can be changed for as long as the page is open when nothing can be saved", async () => {
		vi.stubGlobal("window", {
			addEventListener: () => {},
			get localStorage() {
				throw new Error("denied");
			},
		});
		const sound = await load();
		sound.toggleSound();
		expect(sound.isSoundOn()).toBe(false);
	});
});

describe("the win sound of the page", () => {
	it("plays as a sample, within the tap, when the sound is turned on, and not when it is turned off", async () => {
		const sound = await load();
		sound.toggleSound();
		expect(opened).toEqual([]);
		sound.toggleSound();
		expect(opened).toEqual([["play"]]);
	});

	it("is silenced when the sound is turned off, also between the winning tap and the confetti", async () => {
		const sound = await load();
		sound.readyWinSound();
		sound.toggleSound();
		expect(opened).toEqual([["stop"]]);
	});

	it("is only one: a new one silences the one before", async () => {
		const sound = await load();
		sound.readyWinSound();
		sound.playWinSound();
		sound.readyWinSound();
		sound.playWinSound();
		expect(opened).toEqual([["play", "stop"], ["play"]]);
	});
});

describe("the switch in the built page", () => {
	it("has its name and role, and claims neither state in its drawing", async () => {
		vi.resetModules();
		const { SoundSwitch } = await import("./SoundSwitch");
		saved.set("conexiones:sound", "false");
		const html = renderToStaticMarkup(
			createElement(SoundSwitch, { className: "" }),
		);
		expect(html).toMatch(/^<button[^>]* role="switch"/);
		expect(html).toContain('aria-label="Sonido al ganar"');
		// The speaker alone: no waves and no cross.
		expect(html.match(/<path/g)).toHaveLength(1);
	});
});
