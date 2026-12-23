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

/** A puzzles/ folder; only the file names matter to the schedule. */
function folder(ids: number[], rotation: Rotation): string {
	const dir = mkdtempSync(join(tmpdir(), "conexiones-schedule-"));
	for (const id of ids)
		writeFileSync(join(dir, `${String(id).padStart(3, "0")}.json`), "{}");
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
		expect(again).toEqual({ rotation: deployed.rotation, added: [] });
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
		expect(calendar(FIRST, 5)).toEqual([
			"2026-12-28  #6",
			"2026-12-29  #7",
			"2026-12-30  #8",
		]);
		expect(calendar(FIRST, 8)).toHaveLength(14);
	});
});
