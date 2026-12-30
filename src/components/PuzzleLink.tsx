import { type HistoryState, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { Puzzle } from "~/data/schema";
import { slideTo } from "./pageChange";

type Entry = Pick<Puzzle, "id" | "difficulty" | "tiles">;

interface PuzzleLinkProps {
	/** The puzzle on the board. */
	from: Entry;
	to: Entry;
	/** Stay on the home page and change its board, instead of opening the puzzle's own page. */
	home: boolean;
	className: string;
	children: ReactNode;
}

/** Leads from one of a day's puzzles to another. */
export function PuzzleLink({ from, to, home, ...rest }: PuzzleLinkProps) {
	const current = from.id === to.id;
	const slide = slideTo(from, to);
	const props = {
		...rest,
		"aria-current": current ? ("true" as const) : undefined,
		// The back button leaves the day; it does not walk through its puzzles.
		replace: true,
		state: current || (({ opens }: HistoryState) => ({ opens, slide })),
	};
	return home ? (
		<Link {...props} search={{ numero: to.id }} to="/" />
	) : (
		<Link {...props} params={{ id: String(to.id) }} to="/rompecabezas/$id" />
	);
}
