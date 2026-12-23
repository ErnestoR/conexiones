// Gives the puzzles that have no day yet their place in the daily rotation
// (puzzles/rotation.json). By itself it only prints what a deploy right now
// would do: `pnpm schedule:puzzles`. The deploy workflow passes --write, and
// nothing else may: a date chosen before the puzzles go live can be over by
// the time they do, and then today's puzzle changes under the players.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	ROTATION_FILE,
	type Rotation,
	rotationIssues,
	rotationSchema,
	unscheduledIds,
} from "../src/data/rotation.ts";
import {
	dailyPuzzleId,
	dateOf,
	dayNumber,
	dayOf,
	scheduleNew,
} from "../src/game/daily.ts";
import { PUZZLES_DIR, realPuzzleIds } from "./puzzle-files.ts";

export interface Schedule {
	rotation: Rotation;
	/** The puzzles that got their days just now. */
	added: number[];
}

/** The schedule of the puzzles in `dir` if they went live at `goLive`. Throws when the committed one is broken. */
export function schedulePuzzles(dir: string, goLive: Date): Schedule {
	const raw: unknown = JSON.parse(
		readFileSync(join(dir, ROTATION_FILE), "utf8"),
	);
	const ids = realPuzzleIds(dir);
	const issues = rotationIssues(raw, ids);
	if (issues.length > 0)
		throw new Error(`${ROTATION_FILE} is broken:\n  ${issues.join("\n  ")}`);
	const committed = rotationSchema.parse(raw);
	return {
		rotation: scheduleNew(committed, ids, goLive),
		added: unscheduledIds(committed, ids),
	};
}

/** Tabs and one value per line, as Biome formats `puzzles/`. */
export function writeRotation(dir: string, rotation: Rotation): void {
	writeFileSync(
		join(dir, ROTATION_FILE),
		`${JSON.stringify(rotation, null, "\t")}\n`,
	);
}

/** One line per day, from `today` until every puzzle has had its first turn (two weeks when all have). */
export function calendar(rotation: Rotation, today: number): string[] {
	const last = rotation.entries.at(-1);
	if (!last) return [];
	const ids = rotation.entries.flatMap((entry) => entry.puzzles);
	const end = dayOf(last.from) + ids.length - ids.indexOf(last.start);
	const days = end > today ? end - today : 14;
	return Array.from(
		{ length: days },
		(_, i) => `${dateOf(today + i)}  #${dailyPuzzleId(rotation, today + i)}`,
	);
}

if (import.meta.main) {
	const write = process.argv.includes("--write");
	if (write && process.env.GITHUB_ACTIONS !== "true") {
		console.error(
			"✖ --write belongs to the deploy workflow: only it knows the day the puzzles go live.",
		);
		process.exit(1);
	}
	const now = new Date();
	const { rotation, added } = schedulePuzzles(PUZZLES_DIR, now);
	if (write && added.length > 0) writeRotation(PUZZLES_DIR, rotation);
	console.log(
		added.length === 0
			? "Every puzzle has its days."
			: `${write ? "Scheduled" : "A deploy right now would schedule"} ${added.length} new puzzle(s): ${added.join(", ")}.`,
	);
	for (const line of calendar(rotation, dayNumber(now))) console.log(line);
}
