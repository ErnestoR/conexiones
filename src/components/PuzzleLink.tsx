import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

interface PuzzleLinkProps {
	id: number;
	/** Stay on the home page and change its board, instead of opening the puzzle's own page. */
	home: boolean;
	current?: boolean;
	className: string;
	children: ReactNode;
}

/** Leads from one of a day's puzzles to another. */
export function PuzzleLink({ id, home, current, ...rest }: PuzzleLinkProps) {
	const props = {
		...rest,
		"aria-current": current ? ("true" as const) : undefined,
		// The back button leaves the day; it does not walk through its puzzles.
		replace: true,
	};
	return home ? (
		<Link {...props} search={{ numero: id }} to="/" />
	) : (
		<Link {...props} params={{ id: String(id) }} to="/rompecabezas/$id" />
	);
}
