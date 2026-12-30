import { type ReactNode, useEffect, useRef } from "react";
import type { MonthFile, Puzzle, PuzzleCard } from "~/data/schema";
import { LoadFailed } from "./LoadFailed";
import { Skeleton } from "./Skeleton";
import { focusHeading } from "./useHeadingFocus";
import { useMonth } from "./useMonth";

interface WithPuzzlesProps {
	/** Where these puzzles are. */
	file: MonthFile;
	cards: readonly PuzzleCard[];
	children: (puzzles: readonly Puzzle[]) => ReactNode;
}

/** Turns cards into puzzles: a placeholder until their month arrives, and a message when it does not. Never a board without its words. */
export function WithPuzzles({ file, cards, children }: WithPuzzlesProps) {
	const month = useMonth(file);
	const { puzzles } = month;
	const shown = puzzles
		? "board"
		: month.failures > 0
			? "failure"
			: "placeholder";

	/** Whether what is here has the focus, or is what the player was at: what comes in its place takes over. A page that opens does not. */
	const attended = useRef(false);
	useEffect(() => {
		if (attended.current) focusHeading();
		if (shown !== "placeholder") attended.current = true;
	}, [shown]);

	if (puzzles)
		return children(
			cards.flatMap(({ id }) => {
				const puzzle = puzzles.get(id);
				return puzzle ? [puzzle] : [];
			}),
		);
	if (shown === "failure")
		return (
			<LoadFailed month={month}>
				<h1 className="text-lg font-bold text-balance">
					No pudimos cargar el rompecabezas
				</h1>
			</LoadFailed>
		);
	return (
		<>
			{/* For whoever follows a link and gets here before its puzzle. */}
			<h1
				className="sr-only"
				onFocus={() => {
					attended.current = true;
				}}
			>
				Cargando el rompecabezas
			</h1>
			<Skeleton />
		</>
	);
}
