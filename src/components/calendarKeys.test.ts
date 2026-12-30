import { describe, expect, it } from "vitest";
import { calendarTarget, type Spot } from "./calendarKeys";

/** December 2026: the 1st is a Tuesday, the 31st a Thursday. */
const december = {
	month: "2026-12",
	last: null as string | null,
	entry: "2026-12-15",
	buttons: [true, true],
};
const go = (key: string, from: Spot, where: Partial<typeof december> = {}) =>
	calendarTarget(key, from, { ...december, ...where });

describe("calendarTarget", () => {
	it("up from the first days goes to the nearer month button", () => {
		expect(go("ArrowUp", { day: "2026-12-01" })).toEqual({ button: 0 });
		expect(go("ArrowUp", { day: "2026-12-06" })).toEqual({ button: 0 });
		expect(go("ArrowUp", { day: "2026-12-04" })).toEqual({ button: 1 });
		expect(go("ArrowUp", { day: "2026-12-05" })).toEqual({ button: 1 });
	});

	it("or to the one that can be pressed, or to none", () => {
		const first = { buttons: [false, true] };
		expect(go("ArrowUp", { day: "2026-12-01" }, first)).toEqual({ button: 1 });
		const last = { buttons: [true, false] };
		expect(go("ArrowUp", { day: "2026-12-05" }, last)).toEqual({ button: 0 });
		const only = { buttons: [false, false] };
		expect(go("ArrowUp", { day: "2026-12-05" }, only)).toBeNull();
	});

	it("left and right go between the buttons that can be pressed", () => {
		expect(go("ArrowRight", { button: 0 })).toEqual({ button: 1 });
		expect(go("ArrowLeft", { button: 1 })).toEqual({ button: 0 });
		expect(go("ArrowLeft", { button: 0 })).toBeNull();
		expect(go("ArrowRight", { button: 1 })).toBeNull();
		const last = { buttons: [true, false] };
		expect(go("ArrowRight", { button: 0 }, last)).toBeNull();
		expect(go("ArrowUp", { button: 0 })).toBeNull();
	});

	it("down from them goes back to the day, or to its column in another month", () => {
		const back = { last: "2026-12-03", entry: "2026-12-03" };
		expect(go("ArrowDown", { button: 1 }, back)).toEqual({ day: "2026-12-03" });
		// A Thursday: January 2027 starts on a Friday.
		const next = { ...back, month: "2027-01", entry: "2027-01-01" };
		expect(go("ArrowDown", { button: 1 }, next)).toEqual({ day: "2027-01-07" });
	});

	it("down goes where `Tab` does while no day has had the focus", () => {
		expect(go("ArrowDown", { button: 0 })).toEqual({ day: "2026-12-15" });
	});

	it("nothing is below the last days", () => {
		expect(go("ArrowDown", { day: "2026-12-31" })).toBeNull();
		expect(go("ArrowDown", { day: "2026-12-25" })).toBeNull();
	});

	it("on a day the other keys are the calendar's, and a button has none of them", () => {
		expect(go("PageDown", { day: "2026-12-31" })).toEqual({
			day: "2027-01-31",
		});
		for (const key of ["PageDown", "Home", "Enter"])
			expect(go(key, { button: 0 })).toBeNull();
	});
});
