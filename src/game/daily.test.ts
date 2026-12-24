import { describe, expect, it } from "vitest";
import {
	playableRotation,
	type Rotation,
	rotationIssues,
	unscheduledIds,
} from "~/data/rotation";
import {
	dailyPuzzleId,
	dateOf,
	dayNumber,
	dayOf,
	FIRST_DAY,
	scheduleNew,
} from "./daily";

const ids = (first: number, last: number) =>
	Array.from({ length: last - first + 1 }, (_, i) => first + i);

/** What was live when the rotation file was introduced: puzzles 1 to 8 from the first day. */
const FIRST_EIGHT: Rotation = {
	entries: [{ from: FIRST_DAY, start: 1, puzzles: ids(1, 8) }],
};

/** The puzzles from one date to another, both included. */
function shown(rotation: Rotation, from: string, to: string): number[] {
	return ids(dayOf(from), dayOf(to)).map((day) => dailyPuzzleId(rotation, day));
}

/** A deploy with puzzles 1 to `last`, at an instant such as `2027-01-10T12:00-06:00` (Mexico City). */
function deploy(before: Rotation, last: number, goLive: string): Rotation {
	const now = new Date(goLive);
	const after = scheduleNew(before, ids(1, last), now);
	// Whatever the case under test: no player anywhere sees their day change, today included.
	for (let offset = -12; offset <= 14; offset += 1) {
		const localDate = new Date(now.getTime() + offset * 3_600_000)
			.toISOString()
			.slice(0, 10);
		for (let day = -3; day <= dayOf(localDate); day += 1)
			expect(dailyPuzzleId(after, day)).toBe(dailyPuzzleId(before, day));
	}
	expect(rotationIssues(after, ids(1, last))).toEqual([]);
	expect(unscheduledIds(after, ids(1, last))).toEqual([]);
	return after;
}

describe("dayNumber", () => {
	it("is 0 on the first day and counts local calendar days", () => {
		expect(dayNumber(new Date(2026, 11, 23, 0))).toBe(0);
		expect(dayNumber(new Date(2026, 11, 23, 23, 59))).toBe(0);
		expect(dayNumber(new Date(2026, 11, 24, 0))).toBe(1);
		expect(dayNumber(new Date(2027, 0, 1, 12))).toBe(9);
	});

	it("agrees with the dates in the rotation file", () => {
		expect(dayOf("2027-01-01")).toBe(9);
		expect(dateOf(9)).toBe("2027-01-01");
		expect(dateOf(dayOf("2028-02-29"))).toBe("2028-02-29");
	});
});

describe("dailyPuzzleId", () => {
	it("shows the first eight in order and starts over", () => {
		expect(shown(FIRST_EIGHT, "2026-12-23", "2027-01-01")).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8, 1, 2,
		]);
	});

	it("counts back when the clock is set before the first day", () => {
		expect(shown(FIRST_EIGHT, "2026-12-20", "2026-12-23")).toEqual([
			6, 7, 8, 1,
		]);
	});

	it("has nothing to show without entries", () => {
		expect(() => dailyPuzzleId({ entries: [] }, 0)).toThrow("No puzzles");
	});
});

describe("adding puzzles", () => {
	it("during the first turn: they wait for the puzzles that have not come up yet", () => {
		const after = deploy(FIRST_EIGHT, 13, "2026-12-26T12:00-06:00");
		expect(shown(after, "2026-12-26", "2027-01-06")).toEqual([
			4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1, 2,
		]);
	});

	it("after the first turn: they start on the first date nobody has reached, then the whole set goes on", () => {
		// The case that used to turn #2 into #10: day 9, from 8 to 13 puzzles.
		const after = deploy(FIRST_EIGHT, 13, "2027-01-01T12:00-06:00");
		expect(after.entries[1]).toEqual({
			from: "2027-01-03",
			start: 9,
			puzzles: [9, 10, 11, 12, 13],
		});
		expect(shown(after, "2027-01-01", "2027-01-09")).toEqual([
			2, 3, 9, 10, 11, 12, 13, 1, 2,
		]);
		// Every puzzle once per turn from then on.
		expect(new Set(shown(after, "2027-01-08", "2027-01-20")).size).toBe(13);
	});

	it("twice close together: the second batch follows the first instead of cutting in", () => {
		const first = deploy(FIRST_EIGHT, 12, "2027-01-10T12:00-06:00");
		const running = deploy(first, 15, "2027-01-11T18:00-06:00");
		expect(shown(running, "2027-01-12", "2027-01-19")).toEqual([
			9, 10, 11, 12, 13, 14, 15, 1,
		]);
		// The same day, before the first batch has started.
		const sameDay = deploy(first, 15, "2027-01-10T13:00-06:00");
		expect(shown(sameDay, "2027-01-11", "2027-01-19")).toEqual([
			4, 9, 10, 11, 12, 13, 14, 15, 1,
		]);
	});

	it("late: only the day of the deploy counts, however long ago the puzzles were published", () => {
		// Published on January 2 and stuck in a pull request; `deploy` checks that nothing moved until then.
		const after = deploy(FIRST_EIGHT, 10, "2027-01-15T09:00-06:00");
		expect(after.entries[1]?.from).toBe("2027-01-17");
		expect(shown(after, "2027-01-14", "2027-01-19")).toEqual([
			7, 8, 1, 9, 10, 1,
		]);
	});

	it("leaves the evening's and the small hours' players alone too", () => {
		for (const [goLive, from] of [
			["2027-01-10T00:30-06:00", "2027-01-11"],
			["2027-01-10T23:59-06:00", "2027-01-12"],
			// Already the 11th in Kiribati (UTC+14).
			["2027-01-10T10:00Z", "2027-01-12"],
		] as const)
			expect(deploy(FIRST_EIGHT, 9, goLive).entries[1]?.from).toBe(from);
	});

	it("changes nothing when every puzzle has its days", () => {
		expect(
			scheduleNew(FIRST_EIGHT, ids(1, 8), new Date("2027-02-01T12:00Z")),
		).toBe(FIRST_EIGHT);
	});
});

describe("an empty rotation", () => {
	it("after a replace-all: #1 is the puzzle of the day it goes live, and later additions wait their turn", () => {
		const after = scheduleNew(
			{ entries: [] },
			ids(1, 5),
			new Date("2027-01-10T12:00-06:00"),
		);
		expect(after.entries).toEqual([
			{ from: "2027-01-10", start: 1, puzzles: [1, 2, 3, 4, 5] },
		]);
		const added = deploy(after, 7, "2027-01-11T12:00-06:00");
		expect(shown(added, "2027-01-10", "2027-01-17")).toEqual([
			1, 2, 3, 4, 5, 6, 7, 1,
		]);
	});

	it("before that deploy, or with placeholders only: every puzzle in order from the first day", () => {
		const placeholders = playableRotation({ entries: [] }, [901, 902, 903]);
		expect(shown(placeholders, "2026-12-22", "2026-12-26")).toEqual([
			903, 901, 902, 903, 901,
		]);
		expect(playableRotation(FIRST_EIGHT, ids(1, 9))).toBe(FIRST_EIGHT);
	});
});

describe("rotationIssues", () => {
	const two: Rotation = {
		entries: [
			...FIRST_EIGHT.entries,
			{ from: "2027-01-03", start: 9, puzzles: [9, 10] },
		],
	};

	it("accepts what the deploy writes, with puzzles still waiting for one", () => {
		expect(rotationIssues(two, ids(1, 10))).toEqual([]);
		expect(rotationIssues(two, ids(1, 12))).toEqual([]);
		expect(rotationIssues({ entries: [] }, ids(1, 3))).toEqual([]);
		expect(unscheduledIds(two, ids(1, 12))).toEqual([11, 12]);
	});

	it.each<[string, (rotation: Rotation) => unknown, string]>([
		["a missing list", () => ({}), "entries: "],
		[
			"a puzzle without a file",
			(r) => {
				r.entries[1]?.puzzles.push(11);
				return r;
			},
			"entry from 2027-01-03: puzzle 11 does not exist",
		],
		[
			"a puzzle scheduled twice",
			(r) => {
				r.entries[1]?.puzzles.push(4);
				return r;
			},
			"entry from 2027-01-03: puzzle 4 is already scheduled",
		],
		[
			"dates out of order",
			(r) => ({ entries: r.entries.toReversed() }),
			"entry from 2026-12-23: starts before the previous entry (2027-01-03)",
		],
		[
			"a start that skips puzzles",
			(r) => ({
				entries: r.entries.map((e, i) => (i === 1 ? { ...e, start: 3 } : e)),
			}),
			"entry from 2027-01-03: starts at puzzle 3; the schedule is at 9",
		],
		[
			"a date that cuts the first turn short",
			(r) => ({
				entries: r.entries.map((e, i) =>
					i === 1 ? { ...e, from: "2026-12-27" } : e,
				),
			}),
			"entry from 2026-12-27: starts at puzzle 9; the schedule is at 5",
		],
		[
			"an impossible date",
			(r) => ({
				entries: r.entries.map((e) => ({ ...e, from: "2027-02-30" })),
			}),
			"entries.0.from: ",
		],
	])("reports %s", (_, change, message) => {
		const issues = rotationIssues(change(structuredClone(two)), ids(1, 10));
		expect(issues.join("\n")).toContain(message);
	});
});
