import type { Group } from "./schema/puzzle.js";
import { normalizeEntry } from "./validation/normalize.js";

function hashSeed(seed: string): number {
	let hash = 0x811c9dc5;
	for (const char of seed) {
		hash ^= char.codePointAt(0) ?? 0;
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

/** Deterministic PRNG (mulberry32) seeded from a string. */
export function createSeededRandom(seed: string): () => number {
	let state = hashSeed(seed);
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function fisherYates<T>(items: readonly T[], random: () => number): T[] {
	const copy = [...items];
	for (let i = copy.length - 1; i > 0; i -= 1) {
		const j = Math.floor(random() * (i + 1));
		const a = copy[i];
		const b = copy[j];
		if (a !== undefined && b !== undefined) {
			copy[i] = b;
			copy[j] = a;
		}
	}
	return copy;
}

/**
 * A board is well mixed when no three consecutive entries share a group and
 * no row of `rowSize` holds more than two entries from the same group.
 */
export function isWellMixed(
	board: readonly string[],
	groupOf: ReadonlyMap<string, number>,
	rowSize = 4,
): boolean {
	const groups = board.map((word) => groupOf.get(normalizeEntry(word)) ?? -1);
	for (let i = 2; i < groups.length; i += 1) {
		if (groups[i] === groups[i - 1] && groups[i] === groups[i - 2]) {
			return false;
		}
	}
	for (let start = 0; start < groups.length; start += rowSize) {
		const counts = new Map<number, number>();
		for (const group of groups.slice(start, start + rowSize)) {
			const count = (counts.get(group) ?? 0) + 1;
			if (count > 2) {
				return false;
			}
			counts.set(group, count);
		}
	}
	return true;
}

/**
 * Produces the player-facing board: a seeded permutation of all group words
 * that keeps members of the same group from clustering. Deterministic for a
 * given seed so a puzzle can be regenerated from its metadata.
 */
export function shuffleBoard(groups: readonly Group[], seed: string): string[] {
	const groupOf = new Map<string, number>();
	const words: string[] = [];
	groups.forEach((group, index) => {
		for (const word of group.words) {
			groupOf.set(normalizeEntry(word), index);
			words.push(word);
		}
	});
	const random = createSeededRandom(seed);
	let board = fisherYates(words, random);
	for (
		let attempt = 0;
		attempt < 2000 && !isWellMixed(board, groupOf);
		attempt += 1
	) {
		board = fisherYates(words, random);
	}
	return board;
}
