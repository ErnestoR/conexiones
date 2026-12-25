import { Link } from "@tanstack/react-router";
import { isKids, type Puzzle } from "~/data/schema";
import { dayName, longDayName } from "~/game/calendar";
import { DifficultyIndicator } from "./DifficultyIndicator";
import { ProgressMark } from "./ProgressMark";
import { ThemeMark } from "./ThemeMark";

/** What a puzzle shows before its day: when it opens, and nothing of what is in it. */
export function LockedPuzzle({
	puzzle,
}: {
	puzzle: Pick<
		Puzzle,
		"id" | "audience" | "date" | "difficulty" | "tiles" | "theme"
	>;
}) {
	const kids = isKids(puzzle);
	return (
		<div className="flex flex-col items-center gap-4 text-center">
			<div className="flex flex-wrap items-center justify-center gap-x-2">
				<h1 className="text-lg font-bold text-balance">
					Rompecabezas {kids ? `del ${dayName(puzzle.date)}` : `#${puzzle.id}`}
				</h1>
				{kids ? null : (
					<DifficultyIndicator
						showLabel
						tier={puzzle.difficulty}
						tiles={puzzle.tiles}
					/>
				)}
				{puzzle.theme ? <ThemeMark showLabel theme={puzzle.theme} /> : null}
			</div>
			<div className="flex w-full flex-col items-center gap-3 rounded-2xl border border-dashed border-stone-300 px-6 py-12 dark:border-stone-700">
				<ProgressMark className="size-10" result="locked" />
				<p className="font-semibold text-balance">
					Se abre {kids ? "" : "a la medianoche, al empezar "}el{" "}
					{longDayName(puzzle.date)}.
				</p>
				{kids ? null : (
					<p className="text-sm text-balance text-stone-600 dark:text-stone-400">
						Si dejas esta página abierta, aparecerá aquí.
					</p>
				)}
			</div>
			<Link
				className="rounded-full border border-stone-900 px-4 py-2.5 text-sm font-semibold hover:bg-stone-200 dark:border-stone-100 dark:hover:bg-stone-800"
				to={kids ? "/ninos" : "/"}
			>
				{kids ? "Ir al de hoy" : "Ir a los de hoy"}
			</Link>
		</div>
	);
}
