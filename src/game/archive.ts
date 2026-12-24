import {
	ARCHIVE_FILTERS,
	type ArchiveFilter,
	type DifficultyTier,
	FILTER_SLUGS,
	type Puzzle,
	type TileKind,
} from "~/data/schema";
import type { Month } from "./calendar";
import { puzzlesOn } from "./daily";

/** The archive's search params: `?dificultad=<slug>`, or nothing for every puzzle, and `?mes=2026-12`, or nothing for this month's calendar. */
export type ArchiveSearch = { dificultad?: string; mes?: Month };

/** The URL of a filter. */
export function archiveSearch(filter: ArchiveFilter | null): ArchiveSearch {
	return filter === null ? {} : { dificultad: FILTER_SLUGS[filter] };
}

/** The filter a URL names, or null for every puzzle (missing or unknown value). */
export function archiveFilter(search: {
	dificultad?: unknown;
}): ArchiveFilter | null {
	return (
		ARCHIVE_FILTERS.find(
			(filter) => FILTER_SLUGS[filter] === search.dificultad,
		) ?? null
	);
}

/**
 * The puzzles a filter lists, or every puzzle without one. Pictogram puzzles
 * have a tier like any other, so they are listed under it too.
 */
export function filterPuzzles<
	T extends { difficulty: DifficultyTier; tiles: TileKind },
>(puzzles: readonly T[], filter: ArchiveFilter | null): readonly T[] {
	if (filter === null) return puzzles;
	return puzzles.filter((puzzle) =>
		filter === "pictogram"
			? puzzle.tiles === "pictogram"
			: puzzle.difficulty === filter,
	);
}

/** The archive's list: each date that has a puzzle, newest first, with its puzzles in the order a day plays them. */
export function puzzlesByDate<
	T extends Pick<Puzzle, "date" | "difficulty" | "tiles">,
>(puzzles: readonly T[]): { date: string; day: T[] }[] {
	return [...new Set(puzzles.map(({ date }) => date))]
		.sort()
		.reverse()
		.map((date) => ({ date, day: puzzlesOn(puzzles, date) }));
}

/** `Aleatorio`: an unplayed puzzle from the pool, or any of them once all are played. */
export function randomPuzzle<T>(
	pool: readonly T[],
	unplayed: (puzzle: T) => boolean,
	rng: () => number = Math.random,
): T | undefined {
	const fresh = pool.filter(unplayed);
	const from = fresh.length > 0 ? fresh : pool;
	return from[Math.floor(rng() * from.length)];
}
