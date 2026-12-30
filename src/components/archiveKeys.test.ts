import { describe, expect, it } from "vitest";
import { archiveTarget, type Stop } from "./archiveKeys";

/** `Aleatorio`, `Todos` in use and two more filters, over a day with two puzzles, one with three and one with one. */
const archive = {
	buttons: [true, true, true, true],
	chosen: 1,
	days: ["c", "c", "b", "b", "b", "a"],
	entry: 0,
};
const from = (stop: Stop, changes: Partial<typeof archive> = {}) => {
	return (key: string) => {
		const to = archiveTarget(key, stop, { ...archive, ...changes });
		return to === null || to === "calendar" ? to : `${to.on} ${to.at}`;
	};
};
const puzzle = (at: number): Stop => ({ on: "puzzle", at });
const button = (at: number): Stop => ({ on: "button", at });

describe("the arrows in the archive", () => {
	it("connect the calendar, the filter in use and the list", () => {
		expect(from("calendar")("ArrowDown")).toBe("button 1");
		expect(from(button(1))("ArrowUp")).toBe("calendar");
		expect(from(button(3))("ArrowDown")).toBe("puzzle 0");
		expect(from(puzzle(0))("ArrowUp")).toBe("button 1");
	});

	it("go back into the list where the player was", () => {
		expect(from(button(1), { entry: 4 })("ArrowDown")).toBe("puzzle 4");
	});

	it("go along the buttons, past one that is off", () => {
		expect(from(button(1))("ArrowLeft")).toBe("button 0");
		expect(from(button(0))("ArrowLeft")).toBeNull();
		expect(from(button(3))("ArrowRight")).toBeNull();
		const off = { buttons: [false, true, true, true] };
		expect(from(button(1), off)("ArrowLeft")).toBeNull();
	});

	it("go from puzzle to puzzle, across the days", () => {
		expect(from(puzzle(1))("ArrowDown")).toBe("puzzle 2");
		expect(from(puzzle(2))("ArrowUp")).toBe("puzzle 1");
		expect(from(puzzle(5))("ArrowDown")).toBeNull();
	});

	it("leave the page alone when the list is empty", () => {
		const empty = { days: [], entry: -1 };
		expect(from(button(1), empty)("ArrowDown")).toBeNull();
	});
});

describe("the longer steps in the list", () => {
	it("go to its ends", () => {
		expect(from(puzzle(3))("Home")).toBe("puzzle 0");
		expect(from(puzzle(3))("End")).toBe("puzzle 5");
	});

	it("go to the first puzzle of the day above or below", () => {
		expect(from(puzzle(0))("PageDown")).toBe("puzzle 2");
		expect(from(puzzle(3))("PageDown")).toBe("puzzle 5");
		expect(from(puzzle(5))("PageUp")).toBe("puzzle 2");
		expect(from(puzzle(4))("PageUp")).toBe("puzzle 0");
	});

	it("end with the list", () => {
		expect(from(puzzle(1))("PageUp")).toBe("puzzle 0");
		const oneDay = { days: ["a", "a", "a"] };
		expect(from(puzzle(0), oneDay)("PageDown")).toBe("puzzle 2");
	});
});

it("other keys, and those of the calendar, are not the archive's", () => {
	for (const key of ["Enter", "Tab", "a", "ArrowLeft", "ArrowRight"])
		expect(from(puzzle(2))(key)).toBeNull();
	for (const key of ["ArrowUp", "ArrowLeft", "Home", "PageDown"])
		expect(from("calendar")(key)).toBeNull();
	for (const key of ["Home", "End", "PageUp", "PageDown"])
		expect(from(button(1))(key)).toBeNull();
});
