import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeStorage } from "~/game/fakeStorage";

/** The device's own mode, which can change while the page is open. */
let deviceIsDark: boolean;
let onDevice: () => void;
let events: Map<string, () => void>;
let device: Storage;
let root: { dataset: Record<string, string>; style: Record<string, string> };
let bars: { name?: string; content?: string }[];

beforeEach(() => {
	deviceIsDark = false;
	events = new Map();
	device = fakeStorage();
	root = { dataset: {}, style: {} };
	bars = [];
	vi.stubGlobal("localStorage", device);
	vi.stubGlobal("window", {
		localStorage: device,
		addEventListener: (type: string, run: () => void) => events.set(type, run),
	});
	vi.stubGlobal("matchMedia", (query: string) => {
		expect(query).toBe("(prefers-color-scheme: dark)");
		return {
			matches: deviceIsDark,
			addEventListener: (_: "change", run: () => void) => {
				onDevice = run;
			},
		};
	});
	vi.stubGlobal("document", {
		documentElement: root,
		querySelector: () => bars[0] ?? null,
		createElement: () => ({}),
		head: { append: (bar: object) => bars.push(bar) },
	});
	vi.resetModules();
});
afterEach(() => vi.unstubAllGlobals());

const expectMode = (mode: "light" | "dark") => {
	expect(root.dataset).toEqual({ mode });
	expect(root.style).toEqual({ colorScheme: mode });
	expect(bars).toEqual([
		{ name: "theme-color", content: mode === "dark" ? "#1c1917" : "#fafaf9" },
	]);
};

describe("the colors at the top of a built page, before any module", () => {
	it.each([
		["light", false, "light"],
		["light", true, "light"],
		["dark", false, "dark"],
		["dark", true, "dark"],
		["system", false, "light"],
		["system", true, "dark"],
		[undefined, true, "dark"],
	] as const)(
		"chosen %s, a dark device: %s, is %s",
		async (chosen, isDark, mode) => {
			const { PAINT_FIRST } = await import("./appearance");
			if (chosen) device.setItem("conexiones:appearance", `"${chosen}"`);
			deviceIsDark = isDark;
			new Function(PAINT_FIRST)();
			expectMode(mode);
		},
	);

	it("are the device's when what is saved is broken or cannot be read", async () => {
		const { PAINT_FIRST } = await import("./appearance");
		deviceIsDark = true;
		device.setItem("conexiones:appearance", "light");
		new Function(PAINT_FIRST)();
		expectMode("dark");
		vi.stubGlobal("localStorage", undefined);
		new Function(PAINT_FIRST)();
		expectMode("dark");
	});
});

describe("the colors of an open page", () => {
	it("follow the player at once, and the device only while they are its own", async () => {
		const { appearance, keepPainted } = await import("./appearance");
		keepPainted();
		deviceIsDark = true;
		onDevice();
		expectMode("dark");
		appearance.set("light");
		expectMode("light");
		onDevice();
		expectMode("light");
		appearance.set("system");
		expectMode("dark");
	});

	it("follow another tab, also one whose change was missed while the page slept", async () => {
		const { appearance, keepPainted } = await import("./appearance");
		keepPainted();
		expect(appearance.get()).toBe("system");
		device.setItem("conexiones:appearance", '"dark"');
		events.get("storage")?.();
		expectMode("dark");
	});

	it("change also when nothing can be saved, for as long as the page is open", async () => {
		const { appearance, keepPainted } = await import("./appearance");
		keepPainted();
		vi.stubGlobal("window", {
			get localStorage() {
				throw new Error("denied");
			},
		});
		appearance.set("dark");
		expectMode("dark");
		events.get("visibilitychange")?.();
		expectMode("dark");
		expect(appearance.get()).toBe("dark");
	});
});

it("only this module asks for the device's mode: a style that did would not know what the player chose", () => {
	const src = join(import.meta.dirname, "..");
	const asking = readdirSync(src, { recursive: true, encoding: "utf8" })
		.filter((file) => /(?<!\.test)\.(css|tsx?)$/.test(file))
		.filter((file) =>
			readFileSync(join(src, file), "utf8").includes("prefers-color-scheme"),
		);
	expect(asking).toEqual([join("components", "appearance.ts")]);
});
