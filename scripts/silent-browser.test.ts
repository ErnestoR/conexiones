import { chromium, webkit } from "playwright";
import { afterEach, describe, expect, it, vi } from "vitest";
import { muteSpeakers, openBrowser } from "./silent-browser.ts";

vi.mock("playwright", () => ({
	chromium: { launch: vi.fn(), launchPersistentContext: vi.fn() },
	webkit: { launch: vi.fn(), launchPersistentContext: vi.fn() },
}));

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("openBrowser", () => {
	it("mutes Chromium, also with a window, and keeps the caller's arguments", async () => {
		await openBrowser("chromium");
		await openBrowser("chromium", { headless: false, args: ["--other"] });
		expect(vi.mocked(chromium.launch).mock.calls).toEqual([
			[{ args: ["--mute-audio"] }],
			[{ headless: false, args: ["--other", "--mute-audio"] }],
		]);
	});

	it("mutes every context of WebKit before it is handed over", async () => {
		const addInitScript = vi.fn();
		const newContext = vi.fn(async () => ({ addInitScript }));
		vi.mocked(webkit.launch).mockResolvedValue({ newContext } as never);
		const browser = await openBrowser("webkit", { headless: false });
		await browser.newContext({ locale: "es-MX" });
		await browser.newContext();
		expect(newContext.mock.calls).toEqual([[{ locale: "es-MX" }], [undefined]]);
		expect(addInitScript.mock.calls).toEqual([[muteSpeakers], [muteSpeakers]]);
	});

	it("mutes a browser with a profile on the disk too", async () => {
		await openBrowser("chromium", { profile: "a-folder" });
		expect(vi.mocked(chromium.launchPersistentContext).mock.calls).toEqual([
			["a-folder", { args: ["--mute-audio"] }],
		]);
		const addInitScript = vi.fn();
		vi.mocked(webkit.launchPersistentContext).mockResolvedValue({
			addInitScript,
		} as never);
		await openBrowser("webkit", { profile: "a-folder", locale: "es-MX" });
		expect(vi.mocked(webkit.launchPersistentContext).mock.calls).toEqual([
			["a-folder", { locale: "es-MX" }],
		]);
		expect(addInitScript.mock.calls).toEqual([[muteSpeakers]]);
	});
});

describe("muteSpeakers", () => {
	it("puts one gain of zero between a page and the speakers, and leaves an offline render alone", () => {
		class Base {
			get destination(): unknown {
				return "speakers";
			}
		}
		class Live extends Base {}
		class Offline extends Base {}
		class Gain {
			readonly connected: unknown[] = [];
			constructor(
				readonly context: unknown,
				readonly options: unknown,
			) {}
			connect(to: unknown) {
				this.connected.push(to);
			}
		}
		vi.stubGlobal("BaseAudioContext", Base);
		vi.stubGlobal("AudioContext", Live);
		vi.stubGlobal("GainNode", Gain);
		muteSpeakers();
		// WebKit runs it twice in a popup.
		muteSpeakers();
		const live = new Live();
		const out = live.destination;
		expect(out).toMatchObject({
			context: live,
			options: { gain: 0 },
			connected: ["speakers"],
		});
		expect(live.destination).toBe(out);
		expect(new Live().destination).not.toBe(out);
		expect(new Offline().destination).toBe("speakers");
	});
});
