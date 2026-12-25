import { describe, expect, it } from "vitest";
import { nextFreeDate, type Scheduled } from "./schedule";

const TAKEN: Scheduled[] = [
	{ type: "easy", date: "2026-12-01" },
	{ type: "easy", date: "2026-12-02" },
	{ type: "medium", date: "2026-12-02" },
	{ type: "pictogram", date: "2026-12-22" },
];

describe("nextFreeDate", () => {
	it("is the first day from the start without a puzzle of that type", () => {
		expect(nextFreeDate(TAKEN, "easy", "2026-12-01")).toBe("2026-12-03");
		expect(nextFreeDate(TAKEN, "medium", "2026-12-01")).toBe("2026-12-01");
		expect(nextFreeDate(TAKEN, "medium", "2026-12-02")).toBe("2026-12-03");
		expect(nextFreeDate(TAKEN, "hard", "2026-12-02")).toBe("2026-12-02");
	});

	it("gives kids puzzles days of their own", () => {
		const taken: Scheduled[] = [...TAKEN, { type: "kids", date: "2026-12-01" }];
		expect(nextFreeDate(taken, "kids", "2026-12-01")).toBe("2026-12-02");
		expect(nextFreeDate(taken, "medium", "2026-12-01")).toBe("2026-12-01");
	});

	it("leaves the days kept for a theme alone", () => {
		expect(nextFreeDate([], "easy", "2026-12-24")).toBe("2026-12-26");
		expect(nextFreeDate([], "easy", "2026-12-31")).toBe("2027-01-02");
		expect(nextFreeDate([], "easy", "2027-01-06")).toBe("2027-01-07");
	});

	it("fills a type from December 1 to the end of January in order", () => {
		const taken: Scheduled[] = [];
		for (let i = 0; i < 57; i += 1)
			taken.push({
				type: "easy",
				date: nextFreeDate(taken, "easy", "2026-12-01"),
			});
		const dates = taken.map(({ date }) => date);
		expect(dates).toEqual([...new Set(dates)].sort());
		expect(dates.at(-1)).toBe("2027-01-31");
	});
});
