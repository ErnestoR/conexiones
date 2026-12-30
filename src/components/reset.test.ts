import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeStorage } from "~/game/fakeStorage";
import { EMPTY_STATS, loadStats, openProgress } from "~/game/storage";

/** Stands in for React: `useResets` is what the setting holds, and the page draws again when it is told. */
vi.mock("react", () => ({
	useSyncExternalStore: (
		subscribe: (listener: () => void) => void,
		get: () => number,
	) => {
		subscribe(() => draws());
		return get();
	},
}));
let draws: () => void;

/** Per tab, in the order in which they were opened: what the browser calls for each event. */
let tabs: Map<string, () => void>[];
let device: Storage;

/** The module as a tab that has just opened gets it. */
async function openTab() {
	const events = new Map<string, () => void>();
	tabs.push(events);
	vi.resetModules();
	vi.stubGlobal("window", {
		localStorage: device,
		addEventListener: (type: string, run: () => void) => events.set(type, run),
	});
	return import("./reset");
}

beforeEach(() => {
	tabs = [];
	draws = vi.fn();
	device = fakeStorage();
});
afterEach(() => vi.unstubAllGlobals());

describe("erasing the progress from a tab", () => {
	it("is noticed there and in a tab that was open before, which may hear of it late", async () => {
		const other = await openTab();
		const tab = await openTab();
		openProgress().saveStats({ ...EMPTY_STATS, played: 3 });
		expect([other.useResets(), tab.useResets()]).toEqual([0, 0]);
		tab.resetProgress();
		expect(tab.useResets()).toBe(1);
		expect(loadStats()).toEqual(EMPTY_STATS);
		expect(draws).toHaveBeenCalledTimes(1);
		// One that slept through the event reads it when it is back in sight.
		tabs[0]?.get("visibilitychange")?.();
		expect(other.useResets()).toBe(1);
		expect(draws).toHaveBeenCalledTimes(2);
		tabs[0]?.get("storage")?.();
		expect(draws).toHaveBeenCalledTimes(2);
	});

	it("counts on from another tab's, also before this one has heard of it", async () => {
		const other = await openTab();
		const tab = await openTab();
		expect(other.useResets()).toBe(0);
		tab.resetProgress();
		other.resetProgress();
		expect(other.useResets()).toBe(2);
		tabs[1]?.get("storage")?.();
		expect(tab.useResets()).toBe(2);
	});

	it("still starts the open game again when nothing can be saved", async () => {
		const tab = await openTab();
		vi.stubGlobal("window", {
			get localStorage() {
				throw new Error("denied");
			},
		});
		tab.resetProgress();
		tab.resetProgress();
		expect(tab.useResets()).toBe(2);
	});
});
