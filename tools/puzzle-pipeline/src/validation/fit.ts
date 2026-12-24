import { measureEntry } from "../game.js";
import type { ArchitectOutput, TileKind } from "../schema/puzzle.js";
import type { ValidationIssue } from "./structural.js";

/**
 * The room for text on a 320 px phone, the smallest the game supports, in em
 * of the usual 14 px: inside a solved bar (`SolvedGroup.tsx`, whose board of
 * words is a little wider) and inside a tile (`Tile.tsx`). The widths of the
 * letters are the game's own; `pnpm smoke play` measures the real page.
 */
const BAR_EMS: Record<TileKind, number> = {
	text: 280 / 14,
	pictogram: 264 / 14,
};
const TILE_EMS = 65 / 14;
const SPACE_EMS = 0.25;
/** A bar has room for two rows of title above its entries. */
const TITLE_ROWS = 2;
/** A third row pushes a tile's first one up to the bulb that a tip puts on its corner, unless it is this much of the tile or less. */
const CLEAR_OF_BULB = 0.82;

/** The width of each row a text takes when it wraps at its spaces. */
function rowsOf(text: string, room: number): number[] {
	const rows: number[] = [];
	for (const word of text.split(/\s+/)) {
		const { ems } = measureEntry(word);
		const row = rows.at(-1);
		if (row !== undefined && row + SPACE_EMS + ems <= room) {
			rows[rows.length - 1] = row + SPACE_EMS + ems;
		} else {
			rows.push(ems);
		}
	}
	return rows;
}

function fitsTile(entry: string): boolean {
	// A tile shrinks its text until the widest word fits.
	const room = Math.max(TILE_EMS, measureEntry(entry).ems);
	const rows = rowsOf(entry, room);
	return (
		rows.length < 3 ||
		(rows.length === 3 && (rows[0] ?? 0) <= CLEAR_OF_BULB * room)
	);
}

/** Titles and entries that a small phone has no room for. */
export function fitIssues(
	{ groups }: Pick<ArchitectOutput, "groups">,
	tiles: TileKind,
): ValidationIssue[] {
	return groups.flatMap(({ category, difficulty, words }) => {
		const issues: ValidationIssue[] = [];
		const rows = rowsOf(category, BAR_EMS[tiles]).length;
		if (rows > TITLE_ROWS) {
			issues.push({
				code: "text-too-long",
				difficulty,
				message: `Category "${category}" (${difficulty}) takes ${rows} lines on a small phone, and only ${TITLE_ROWS} fit. Say the same in about 40 characters.`,
			});
		}
		for (const word of tiles === "text" ? words : []) {
			if (!fitsTile(word)) {
				issues.push({
					code: "text-too-long",
					difficulty,
					words: [word],
					message: `"${word}" (${difficulty}) stacks into too many lines for its tile on a small phone. Use an entry of fewer or shorter words.`,
				});
			}
		}
		return issues;
	});
}
