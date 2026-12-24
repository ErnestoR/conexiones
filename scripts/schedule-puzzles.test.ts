import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Rotation } from "../src/data/rotation";
import { calendar, schedulePuzzles, writeRotation } from "./schedule-puzzles";

const EIGHT = [1, 2, 3, 4, 5, 6, 7, 8];
const FIRST: Rotation = {
	entries: [{ from: "2026-12-23", start: 1, puzzles: EIGHT }],
};

const NO_EVENTS = new Map<string, number>();

/** A puzzles/ folder; the schedule looks at the file names, `theme` and `date`. */
function folder(
	ids: number[],
	rotation: Rotation,
	themed: Record<number, object> = {},
): string {
	const dir = mkdtempSync(join(tmpdir(), "conexiones-schedule-"));
	for (const id of ids)
		writeFileSync(
			join(dir, `${String(id).padStart(3, "0")}.json`),
			JSON.stringify(themed[id] ?? {}),
		);
	writeRotation(dir, rotation);
	return dir;
}

describe("schedulePuzzles", () => {
	it("schedules the files without a day, never a placeholder, and does it once", () => {
		const dir = folder([...EIGHT, 9, 10, 901], FIRST);
		const deployed = schedulePuzzles(dir, new Date("2027-01-10T12:00-06:00"));
		expect(deployed.added).toEqual([9, 10]);
		expect(deployed.rotation.entries.at(-1)).toEqual({
			from: "2027-01-12",
			start: 9,
			puzzles: [9, 10],
		});
		writeRotation(dir, deployed.rotation);
		const again = schedulePuzzles(dir, new Date("2027-03-01T12:00-06:00"));
		expect(again).toEqual({
			rotation: deployed.rotation,
			added: [],
			events: NO_EVENTS,
		});
	});

	it("never schedules a themed puzzle, with a date or without", () => {
		const themed = {
			9: { theme: "navidad", date: "2026-12-25" },
			10: { theme: "navidad" },
		};
		const goLive = new Date("2026-12-24T12:00-06:00");
		const alone = schedulePuzzles(
			folder([...EIGHT, 9, 10], FIRST, themed),
			goLive,
		);
		expect(alone.added).toEqual([]);
		// Nothing to record: the deploy commits only a rotation that changed.
		expect(alone.rotation).toEqual(FIRST);
		expect(alone.events).toEqual(new Map([["2026-12-25", 9]]));
		const mixed = schedulePuzzles(
			folder([...EIGHT, 9, 10, 11], FIRST, themed),
			goLive,
		);
		expect(mixed.added).toEqual([11]);
		expect(mixed.rotation.entries.at(-1)?.puzzles).toEqual([11]);
	});

	it("refuses a rotation that holds a themed puzzle", () => {
		const dir = folder(EIGHT, FIRST, { 3: { theme: "navidad" } });
		expect(() => schedulePuzzles(dir, new Date("2026-12-24T12:00Z"))).toThrow(
			"puzzle 3 has a theme",
		);
	});

	it("refuses to build on a broken rotation", () => {
		expect(() =>
			schedulePuzzles(folder([1, 2], FIRST), new Date("2027-01-10T12:00Z")),
		).toThrow("puzzle 3 does not exist");
	});

	it("writes one value per line, the way Biome formats puzzles/", () => {
		const dir = folder([1], {
			entries: [{ from: "2026-12-23", start: 1, puzzles: [1] }],
		});
		expect(readFileSync(join(dir, "rotation.json"), "utf8")).toBe(
			'{\n\t"entries": [\n\t\t{\n\t\t\t"from": "2026-12-23",\n\t\t\t"start": 1,\n\t\t\t"puzzles": [\n\t\t\t\t1\n\t\t\t]\n\t\t}\n\t]\n}\n',
		);
	});
});

describe("calendar", () => {
	it("runs from today until the newest puzzle has come up", () => {
		expect(calendar(FIRST, NO_EVENTS, 5)).toEqual([
			"2026-12-28  #6",
			"2026-12-29  #7",
			"2026-12-30  #8",
		]);
		expect(calendar(FIRST, NO_EVENTS, 8)).toHaveLength(14);
	});

	it("shows events on their day, and later ones after the last turn", () => {
		const events = new Map([
			["2027-01-06", 10],
			["2026-12-25", 9],
			["2026-01-06", 11],
		]);
		expect(calendar(FIRST, events, 1)).toEqual([
			"2026-12-24  #2",
			"2026-12-25  #9  event, instead of #3",
			"2026-12-26  #4",
			"2026-12-27  #5",
			"2026-12-28  #6",
			"2026-12-29  #7",
			"2026-12-30  #8",
			"2027-01-06  #10  event, instead of #7",
		]);
		expect(calendar({ entries: [] }, events, 1)).toEqual([
			"2026-12-25  #9  event",
			"2027-01-06  #10  event",
		]);
	});
});
