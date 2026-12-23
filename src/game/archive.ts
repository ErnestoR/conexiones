import {
	DIFFICULTY_TIERS,
	type DifficultyTier,
	TIER_SLUGS,
} from "~/data/schema";

/** The tier a URL value names, or null for no filter (missing or unknown value). */
export function tierFromSlug(slug: string | undefined): DifficultyTier | null {
	return DIFFICULTY_TIERS.find((tier) => TIER_SLUGS[tier] === slug) ?? null;
}

/** The puzzles of one tier, or every puzzle when no tier is chosen. */
export function filterByTier<T extends { difficulty: DifficultyTier }>(
	puzzles: readonly T[],
	tier: DifficultyTier | null,
): readonly T[] {
	return tier === null
		? puzzles
		: puzzles.filter((puzzle) => puzzle.difficulty === tier);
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
