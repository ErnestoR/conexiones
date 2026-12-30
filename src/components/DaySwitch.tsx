import { type Puzzle, puzzleType } from "~/data/schema";
import { dayName } from "~/game/calendar";
import type { Progress } from "~/game/progress";
import { DifficultyIndicator } from "./DifficultyIndicator";
import { typeName } from "./difficulty";
import { ProgressMark, RESULT_NAMES } from "./ProgressMark";
import { PuzzleLink } from "./PuzzleLink";

interface DaySwitchProps {
	/** The puzzles of one date, in order. */
	day: readonly Puzzle[];
	current: Puzzle;
	progressOf: (puzzle: Puzzle) => Progress;
	home: boolean;
}

/** Goes from one of the day's puzzles to another, and says how far the player is with each. A day with a single puzzle has none. */
export function DaySwitch({ day, current, progressOf, home }: DaySwitchProps) {
	if (day.length < 2) return null;
	return (
		<nav
			aria-label={`Rompecabezas del ${dayName(current.date)}`}
			className="page-slides:[view-transition-name:day] mx-auto flex w-full max-w-sm flex-wrap gap-1.5"
		>
			{day.map((puzzle) => {
				const progress = progressOf(puzzle);
				return (
					<PuzzleLink
						className="relative flex min-h-12 flex-auto flex-col items-center justify-center gap-1 rounded-xl border border-stone-300 px-[3px] text-xs hover:bg-stone-100 aria-[current]:font-bold dark:border-stone-700 dark:hover:bg-stone-800"
						from={current}
						home={home}
						key={puzzle.id}
						to={puzzle}
					>
						{puzzle.id === current.id ? (
							<span className="page-slides:[view-transition-name:current] absolute inset-0 rounded-[11px] ring-2 ring-stone-900 dark:ring-stone-100" />
						) : null}
						<span aria-hidden="true" className="flex h-4 items-center gap-1.5">
							<DifficultyIndicator
								tier={puzzle.difficulty}
								tiles={puzzle.tiles}
							/>
							<ProgressMark result={progress} />
						</span>
						{/* As wide as in bold, so that the row stays as it is when another one is current. */}
						<span
							className="whitespace-nowrap before:invisible before:block before:h-0 before:font-bold before:content-[attr(data-name)]"
							data-name={typeName(puzzleType(puzzle))}
						>
							{typeName(puzzleType(puzzle))}
							<span className="sr-only">, {RESULT_NAMES[progress]}</span>
						</span>
					</PuzzleLink>
				);
			})}
		</nav>
	);
}
