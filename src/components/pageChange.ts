import { PUZZLE_TYPES, type PuzzleCard, puzzleType } from "~/data/schema";

/** Between two puzzles of a day the new board comes from the side where its type is in the row, and between two months the days come from where they are in the year. */
export type Slide = "later" | "earlier";
/** How a page turns into the next: a day or a row grows into its puzzle, or the puzzle shrinks back into it, the boards or the months slide, or the pages fade. `pageChanges.css` draws each. */
export type PageChange = "open" | "close" | Slide | "fade";

declare module "@tanstack/react-router" {
	interface HistoryState {
		/** In a puzzle's entry: the day or the row that opened it (`opens`). The day's other puzzles take it over. */
		opens?: string | undefined;
		/** The entry has just gone from one of the day's puzzles, or from one month, to another. */
		slide?: Slide | undefined;
	}
}

/** The two pages with days or rows to grow from. */
const LISTS = ["/archivo", "/ninos/dias"];

/** A page that was loaded has a slash at its end, and the same one from a link has not. */
const pageOf = ({ pathname }: Place) => pathname.replace(/(.)\/$/, "$1");

/** What is known of a page: its address, and what its entry of the history holds. */
export interface Place {
	pathname: string;
	href: string;
	/** The day of the puzzle on it, and its number. */
	day?: string | undefined;
	puzzle?: string | undefined;
	state: {
		__TSR_index: number;
		opens?: string | undefined;
		slide?: Slide | undefined;
	};
}

/** Undefined for the puzzle that is on the board already. */
export function slideTo(
	from: Pick<PuzzleCard, "difficulty" | "tiles">,
	to: Pick<PuzzleCard, "difficulty" | "tiles">,
): Slide | undefined {
	const by =
		PUZZLE_TYPES.indexOf(puzzleType(to)) -
		PUZZLE_TYPES.indexOf(puzzleType(from));
	return by === 0 ? undefined : by > 0 ? "later" : "earlier";
}

/** Entries of the history between two pages. None for a link that takes the place of its page, as the ones between a day's puzzles and between months do. */
const stepsTo = (from: Place, to: Place) =>
	to.state.__TSR_index - from.state.__TSR_index;

/** On the way from a puzzle to the list of its section, what it can shrink into, the first one that is in sight: going back, the day or the row that opened it; otherwise its own day, and then its row. */
export function closesInto(from: Place, to: Place): string[] {
	const list = from.pathname.startsWith("/ninos") ? "/ninos/dias" : "/archivo";
	if (pageOf(to) !== list) return [];
	if (stepsTo(from, to) < 0 && from.state.opens) return [from.state.opens];
	return [from.day, from.puzzle].filter((key) => key !== undefined);
}

/** Null when nothing should move: the first page, the same one again, or another filter of a list. */
export function pageChange(
	from: Place | undefined,
	to: Place,
): PageChange | null {
	if (!from || from.href === to.href) return null;
	const steps = stepsTo(from, to);
	if (steps === 0 && to.state.slide) return to.state.slide;
	const [old, next] = [pageOf(from), pageOf(to)];
	if (old === next) return null;
	if (steps > 0 && to.state.opens && LISTS.includes(old)) return "open";
	if (closesInto(from, to).length > 0) return "close";
	return "fade";
}
