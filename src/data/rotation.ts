import { z } from "zod";
import { FIRST_DAY, nextEntry } from "../game/daily.ts";

/** The daily schedule, next to the puzzle files it names. */
export const ROTATION_FILE = "rotation.json";

const id = z.number().int().positive();

const rotationEntrySchema = z.strictObject({
	/** First date of the entry, in each player's local calendar. */
	from: z.iso.date(),
	/** The puzzle shown on `from`. */
	start: id,
	/** The puzzles that joined the rotation with this entry, in playing order. */
	puzzles: z.array(id).min(1),
});

/**
 * `puzzles/rotation.json`: which puzzle is whose day (see `dailyPuzzleId`).
 * Themed puzzles are never in it: an event puzzle carries its own date. Entries are only ever added at the end, by the deploy. `--replace-all`
 * empties the list, and the next deploy starts it over.
 */
export const rotationSchema = z.strictObject({
	entries: z.array(rotationEntrySchema),
});

export type RotationEntry = z.infer<typeof rotationEntrySchema>;
export type Rotation = z.infer<typeof rotationSchema>;

/**
 * The rotation the app plays; `ids` are the puzzles without a theme. While nothing is scheduled (only placeholders,
 * or a replaced set seen before its deploy) every puzzle takes its turn in
 * file order from the first day.
 */
export function playableRotation(
	rotation: Rotation,
	ids: readonly number[],
): Rotation {
	return rotation.entries.length > 0 || ids.length === 0
		? rotation
		: { entries: [nextEntry([], FIRST_DAY, ids)] };
}

/** The ordinary puzzles that have no day yet; the next deploy schedules them. */
export function unscheduledIds(
	rotation: Rotation,
	ordinaryIds: readonly number[],
): number[] {
	const scheduled = new Set(rotation.entries.flatMap((entry) => entry.puzzles));
	return ordinaryIds.filter((id) => !scheduled.has(id));
}

/**
 * What is wrong with a rotation: its shape, a puzzle that does not exist, has a
 * theme or is scheduled twice, dates out of order, or an entry that does not continue the
 * ones before it the way the deploy would have written it.
 */
export function rotationIssues(
	raw: unknown,
	ordinaryIds: readonly number[],
	themedIds: readonly number[] = [],
): string[] {
	const parsed = rotationSchema.safeParse(raw);
	if (!parsed.success)
		return parsed.error.issues.map(
			(issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
		);
	const { entries } = parsed.data;
	const issues: string[] = [];
	const seen = new Set<number>();
	entries.forEach((entry, i) => {
		const fail = (message: string) =>
			issues.push(`entry from ${entry.from}: ${message}`);
		for (const id of entry.puzzles) {
			if (themedIds.includes(id))
				fail(
					`puzzle ${id} has a theme; themed puzzles never enter the rotation`,
				);
			else if (!ordinaryIds.includes(id)) fail(`puzzle ${id} does not exist`);
			if (seen.has(id)) fail(`puzzle ${id} is already scheduled`);
			seen.add(id);
		}
		const before = entries.slice(0, i);
		const previous = before.at(-1);
		if (previous && entry.from < previous.from) {
			fail(`starts before the previous entry (${previous.from})`);
			return;
		}
		const { start } = nextEntry(before, entry.from, entry.puzzles);
		if (entry.start !== start)
			fail(`starts at puzzle ${entry.start}; the schedule is at ${start}`);
	});
	return issues;
}
