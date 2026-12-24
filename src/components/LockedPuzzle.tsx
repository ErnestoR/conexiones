import { Link } from "@tanstack/react-router";
import type { Puzzle } from "~/data/schema";
import { longDayName } from "~/game/calendar";
import { DifficultyIndicator } from "./DifficultyIndicator";
import { ProgressMark } from "./ProgressMark";
import { ThemeMark } from "./ThemeMark";

/** What a puzzle shows before its day: when it opens, and nothing of what is in it. */
export function LockedPuzzle({
	puzzle,
}: {
	puzzle: Pick<Puzzle, "id" | "date" | "difficulty" | "tiles" | "theme">;
}) {
	return (
		<div className="flex flex-col items-center gap-4 text-center">
			<div className="flex flex-wrap items-center justify-center gap-x-2">
				<h1 className="text-lg font-bold">Rompecabezas #{puzzle.id}</h1>
				<DifficultyIndicator
					showLabel
					tier={puzzle.difficulty}
					tiles={puzzle.tiles}
				/>
				{puzzle.theme ? <ThemeMark showLabel theme={puzzle.theme} /> : null}
			</div>
			<div className="flex w-full flex-col items-center gap-3 rounded-2xl border border-dashed border-stone-300 px-6 py-12 dark:border-stone-700">
				<ProgressMark className="size-10" result="locked" />
				<p className="font-semibold text-balance">
					Se abre a la medianoche, al empezar el {longDayName(puzzle.date)}.
				</p>
				<p className="text-sm text-balance text-stone-600 dark:text-stone-400">
					Si dejas esta página abierta, aparecerá aquí.
				</p>
			</div>
			<Link
				className="rounded-full border border-stone-900 px-4 py-2.5 text-sm font-semibold hover:bg-stone-200 dark:border-stone-100 dark:hover:bg-stone-800"
				to="/"
			>
				Ir a los de hoy
			</Link>
		</div>
	);
}
