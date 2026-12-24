// Gives the puzzles that have no day yet their place in the daily rotation
// (puzzles/rotation.json). Themed puzzles never enter it: an event puzzle
// brings its own date, which only shows up in the calendar. By itself it only prints what a deploy right now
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
	type EventDays,
	eventDays,
	rotationPuzzleId,
	scheduleNew,
} from "../src/game/daily.ts";
import { PUZZLES_DIR, puzzleFileNames, realPuzzles } from "./puzzle-files.ts";

export interface Schedule {
	rotation: Rotation;
	/** The puzzles that got their days just now. */
	added: number[];
	events: EventDays;
}

/** The schedule of the puzzles in `dir` if they went live at `goLive`. Throws when the committed one is broken. */
export function schedulePuzzles(dir: string, goLive: Date): Schedule {
	const raw: unknown = JSON.parse(
		readFileSync(join(dir, ROTATION_FILE), "utf8"),
	);
	const { ordinary, themed } = realPuzzles(
		puzzleFileNames(dir).map((file) => ({
			file,
			data: JSON.parse(readFileSync(join(dir, file), "utf8")) as unknown,
		})),
	);
	const issues = rotationIssues(
		raw,
		ordinary,
		themed.map(({ id }) => id),
	);
	if (issues.length > 0)
		throw new Error(`${ROTATION_FILE} is broken:\n  ${issues.join("\n  ")}`);
	const committed = rotationSchema.parse(raw);
	return {
		rotation: scheduleNew(committed, ordinary, goLive),
		added: unscheduledIds(committed, ordinary),
		events: eventDays(themed),
	};
}

/** Tabs and one value per line, as Biome formats `puzzles/`. */
export function writeRotation(dir: string, rotation: Rotation): void {
	writeFileSync(
		join(dir, ROTATION_FILE),
		`${JSON.stringify(rotation, null, "\t")}\n`,
	);
}

/**
 * One line per day, from `today` until every ordinary puzzle has had its first
 * turn (two weeks when all have), then the days of any later event.
 */
export function calendar(
	rotation: Rotation,
	events: EventDays,
	today: number,
): string[] {
	const last = rotation.entries.at(-1);
	const ids = rotation.entries.flatMap((entry) => entry.puzzles);
	const end = last
		? dayOf(last.from) + ids.length - ids.indexOf(last.start)
		: today;
	const until = !last || end > today ? end : today + 14;
	const days = Array.from({ length: until - today }, (_, i) => today + i);
	const later = [...events.keys()]
		.map(dayOf)
		.filter((day) => day >= until)
		.sort((a, b) => a - b);
	return [...days, ...later].map((day) => {
		const id = dailyPuzzleId(rotation, events, day);
		const line = `${dateOf(day)}  #${id}`;
		if (!events.has(dateOf(day))) return line;
		const skipped = rotationPuzzleId(rotation, day);
		return skipped === undefined
			? `${line}  event`
			: `${line}  event, instead of #${skipped}`;
	});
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
	const { rotation, added, events } = schedulePuzzles(PUZZLES_DIR, now);
	if (write && added.length > 0) writeRotation(PUZZLES_DIR, rotation);
	console.log(
		added.length === 0
			? "Every ordinary puzzle has its days."
			: `${write ? "Scheduled" : "A deploy right now would schedule"} ${added.length} new puzzle(s): ${added.join(", ")}.`,
	);
	for (const line of calendar(rotation, events, dayNumber(now)))
		console.log(line);
}
