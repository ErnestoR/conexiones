/**
 * The game's puzzle rules. They live in `src/data/` at the repo root, which has
 * the only copy, and the widths of its letters with the tiles that use them;
 * the generator takes all of them from here and declares none
 * (`test/game.test.ts`). They need the root's `pnpm install` too: the schema
 * of a file imports the root's zod, so use its functions and never mix its schemas with ours.
 */
export { measureEntry } from "../../../src/components/wordWidth.ts";
export { clueIssues } from "../../../src/data/clues.ts";
export {
	PICTOGRAM_COVERAGE,
	PICTOGRAM_FONT,
	stripVariationSelectors,
} from "../../../src/data/pictograms.ts";
export {
	type ContentIssue,
	contentIssues,
	groupSchema,
	misdirectionSchema,
	normalizeEntry,
	normalizeWord,
	validatePuzzleFile,
} from "../../../src/data/puzzleFile.ts";
export { nextFreeDate, type Scheduled } from "../../../src/data/schedule.ts";
export {
	AUDIENCES,
	type Audience,
	type DayType,
	DIFFICULTIES,
	DIFFICULTY_TIERS,
	type Difficulty,
	type DifficultyTier,
	dayType,
	difficultyIndex,
	FIRST_DATE,
	filenameForId,
	isKids,
	isPlaceholderId,
	KIDS_TIER,
	PICTOGRAM_TIER,
	PLACEHOLDER_IDS,
	TILE_KINDS,
	type TileKind,
} from "../../../src/data/schema.ts";
export { THEMES, type Theme } from "../../../src/data/themes.ts";
