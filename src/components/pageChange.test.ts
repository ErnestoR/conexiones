import { describe, expect, it } from "vitest";
import { closesInto, type Place, pageChange, slideTo } from "./pageChange";

const text = { tiles: "text" } as const;
const easy = { ...text, difficulty: "easy" } as const;
const medium = { ...text, difficulty: "medium" } as const;
const hard = { ...text, difficulty: "hard" } as const;
/** A medium one by its tier, but with a place of its own in the row. */
const pictures = { difficulty: "medium", tiles: "pictogram" } as const;

const place = (
	href: string,
	index: number,
	state: Omit<Place["state"], "__TSR_index"> = {},
): Place => ({
	href,
	pathname: href.replace(/\?.*/, ""),
	state: { __TSR_index: index, ...state },
});

describe("slideTo", () => {
	it("goes by the order of the day's row", () => {
		expect(slideTo(easy, medium)).toBe("later");
		expect(slideTo(medium, easy)).toBe("earlier");
		expect(slideTo(easy, pictures)).toBe("later");
		expect(slideTo(pictures, easy)).toBe("earlier");
	});

	it("tells pictograms from a medium one, on the side where the row has them", () => {
		expect(slideTo(medium, pictures)).toBe("later");
		expect(slideTo(pictures, medium)).toBe("earlier");
		expect(slideTo(hard, pictures)).not.toBe(slideTo(pictures, hard));
	});

	it("goes nowhere from a puzzle to itself", () => {
		expect(slideTo(medium, medium)).toBeUndefined();
	});
});

const on = (day: string, page: Place): Place => ({
	...page,
	day,
	puzzle: "7",
});

describe("closesInto", () => {
	const row = on("2026-12-03", place("/rompecabezas/7", 2, { opens: "7" }));

	it("is what the player had tapped, on the way back", () => {
		expect(closesInto(row, place("/archivo", 1))).toEqual(["7"]);
	});

	it("is the puzzle's day for a link, or else its row", () => {
		const both = ["2026-12-03", "7"];
		expect(closesInto(row, place("/archivo", 3))).toEqual(both);
		const home = on("2026-12-03", place("/", 0));
		expect(closesInto(home, place("/archivo", 1))).toEqual(both);
	});

	it("is nothing on any other page, nor in the other section's calendar", () => {
		const kids = on("2026-12-03", place("/ninos/57", 2));
		expect(closesInto(row, place("/privacidad", 3))).toEqual([]);
		expect(closesInto(row, place("/ninos/dias", 3))).toEqual([]);
		expect(closesInto(kids, place("/archivo", 1))).toEqual([]);
		expect(closesInto(place("/", 0), place("/archivo", 1))).toEqual([]);
	});
});

describe("pageChange", () => {
	const archive = place("/archivo", 1);
	const opened = place("/rompecabezas/7", 2, { opens: "2026-12-03" });

	it("does nothing on the first page, nor on the same one again", () => {
		expect(pageChange(undefined, archive)).toBeNull();
		expect(pageChange(archive, place("/archivo", 2))).toBeNull();
	});

	it("does nothing for another filter of the same list, nor on the way back from it", () => {
		const month = place("/archivo?mes=2027-01", 1, { slide: "later" });
		const filtered = place("/archivo?dificultad=media&mes=2027-01", 2);
		expect(pageChange(archive, filtered)).toBeNull();
		expect(pageChange(month, filtered)).toBeNull();
		expect(pageChange(filtered, month)).toBeNull();
	});

	it("slides to another month, in both calendars", () => {
		const later = place("/archivo?mes=2027-01", 1, { slide: "later" });
		const earlier = place("/archivo?mes=2026-12", 1, { slide: "earlier" });
		expect(pageChange(archive, later)).toBe("later");
		expect(pageChange(later, earlier)).toBe("earlier");
		const kids = place("/ninos/dias?mes=2027-01", 4, { slide: "later" });
		expect(pageChange(place("/ninos/dias/", 4), kids)).toBe("later");
	});

	it("does nothing between a page as it was loaded, with a slash, and as a link has it", () => {
		const loaded = place("/archivo/", 1);
		expect(pageChange(loaded, place("/archivo?mes=2027-01", 1))).toBeNull();
		expect(pageChange(loaded, place("/archivo", 2))).toBeNull();
		expect(pageChange(place("/", 0), place("/?numero=8", 1))).toBeNull();
	});

	it("opens a day or a row, and closes it on the way back", () => {
		expect(pageChange(archive, opened)).toBe("open");
		expect(pageChange(opened, archive)).toBe("close");
		// Forward again: the entry still says what opened it.
		expect(pageChange(archive, opened)).toBe("open");
	});

	it("does the same in the kids section, and with the slash that a built page has", () => {
		const days = place("/ninos/dias", 1);
		const kids = place("/ninos/57", 2, { opens: "2026-12-03" });
		expect(pageChange(days, kids)).toBe("open");
		expect(pageChange(kids, days)).toBe("close");
		expect(pageChange(place("/archivo/", 1), opened)).toBe("open");
	});

	it("closes into the day also after a look at its other puzzles", () => {
		const other = place("/rompecabezas/8", 2, {
			opens: "2026-12-03",
			slide: "later",
		});
		expect(pageChange(opened, other)).toBe("later");
		expect(pageChange(other, archive)).toBe("close");
		expect(pageChange(archive, other)).toBe("open");
	});

	it("closes a puzzle on the way to its list, however it was opened", () => {
		const link = place("/archivo?mes=2026-12", 3);
		expect(pageChange(on("2026-12-03", opened), link)).toBe("close");
		expect(pageChange(on("2026-12-30", place("/", 0)), archive)).toBe("close");
		expect(
			pageChange(on("2026-12-30", place("/ninos", 0)), place("/ninos/dias", 1)),
		).toBe("close");
		// Back from `Aleatorio`, which no day opened.
		expect(
			pageChange(on("2026-12-09", place("/rompecabezas/9", 2)), archive),
		).toBe("close");
	});

	it("only fades without a puzzle on the page, or on the way to the other section's list", () => {
		expect(pageChange(place("/privacidad", 2), archive)).toBe("fade");
		expect(pageChange(place("/rompecabezas/900", 0), archive)).toBe("fade");
		expect(pageChange(on("2026-12-30", place("/ninos", 2)), archive)).toBe(
			"fade",
		);
	});

	it("slides between a day's puzzles, on the home page too", () => {
		const home = place("/", 0);
		const second = place("/?numero=8", 0, { slide: "later" });
		expect(pageChange(home, second)).toBe("later");
		expect(
			pageChange(second, place("/?numero=7", 0, { slide: "earlier" })),
		).toBe("earlier");
	});

	it("does not slide when a page is only come back to, whatever its entry says", () => {
		const second = place("/?numero=8", 0, { slide: "later" });
		expect(pageChange(archive, second)).toBe("fade");
		expect(pageChange(place("/privacidad", 1), second)).toBe("fade");
	});

	it("fades for everything else", () => {
		expect(pageChange(place("/", 0), archive)).toBe("fade");
		expect(pageChange(archive, place("/ninos", 2))).toBe("fade");
		// `Aleatorio` has no day or row to grow from.
		expect(pageChange(archive, place("/rompecabezas/3", 2))).toBe("fade");
	});
});
