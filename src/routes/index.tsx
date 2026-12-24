import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Game } from "~/components/Game";
import { LockedPuzzle } from "~/components/LockedPuzzle";
import { Skeleton } from "~/components/Skeleton";
import { useHeadingFocus } from "~/components/useHeadingFocus";
import { useDayInPlay, useToday } from "~/components/useToday";
import { puzzles } from "~/data/puzzles";
import type { Puzzle } from "~/data/schema";
import { dayName } from "~/game/calendar";
import { currentDate, dayOf, puzzlesOn } from "~/game/daily";
import { firstUnfinished } from "~/game/progress";

/** `?numero=33`: which of the day's puzzles is on the board. */
interface HomeSearch {
	numero?: number;
}

export const Route = createFileRoute("/")({
	validateSearch: ({ numero }): HomeSearch =>
		Number.isInteger(numero) ? { numero: numero as number } : {},
	head: () => ({ meta: [{ title: "Conexiones · Rompecabezas de hoy" }] }),
	component: Home,
});

function Home() {
	return (
		<main className="mx-auto max-w-lg px-4 py-4">
			<ClientOnly fallback={<Skeleton />}>
				<Daily />
			</ClientOnly>
		</main>
	);
}

/** The daily puzzles depend on the player's local date, so they only render on the client. */
function Daily() {
	const { numero } = Route.useSearch();
	const { day, catchUp } = useDayInPlay();
	const date = currentDate(puzzles, day);
	const newest = currentDate(puzzles, useToday());
	const shown = `${date} ${numero}`;
	useHeadingFocus(shown);
	if (date === undefined) {
		const [next] = [...puzzles].sort((a, b) => a.date.localeCompare(b.date));
		return next ? (
			<LockedPuzzle puzzle={next} />
		) : (
			<p className="text-center">No hay rompecabezas disponibles.</p>
		);
	}
	const ofDay = puzzlesOn(puzzles, date);
	return (
		<>
			{newest !== undefined && newest > date ? (
				<p
					className="mb-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm font-semibold"
					role="status"
				>
					¡Ya se abrieron los del {dayName(newest)}!
					<button
						className="rounded-full bg-stone-900 px-4 py-2 text-stone-50 hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
						onClick={catchUp}
						type="button"
					>
						Jugar
					</button>
				</p>
			) : null}
			{/* A number of another day, left in the URL overnight, is ignored. */}
			<DailyGame
				asked={ofDay.find(({ id }) => id === numero)}
				key={shown}
				ofDay={ofDay}
				today={day}
			/>
		</>
	);
}

function DailyGame({
	asked,
	ofDay,
	today,
}: {
	asked: Puzzle | undefined;
	ofDay: readonly Puzzle[];
	/** The day in play, which midnight does not change. */
	today: number;
}) {
	// Chosen once: finishing a puzzle does not take its board away.
	const [puzzle] = useState(() => asked ?? firstUnfinished(ofDay));
	if (!puzzle) return null;
	const isToday = dayOf(puzzle.date) === today;
	return (
		<Game
			heading={
				isToday
					? `Rompecabezas de hoy · #${puzzle.id}`
					: `Rompecabezas #${puzzle.id}`
			}
			home
			note={
				isToday ? null : (
					<p className="text-sm font-semibold text-balance">
						Hoy no hay rompecabezas nuevos: juega los del {dayName(puzzle.date)}
						.
					</p>
				)
			}
			puzzle={puzzle}
			today={today}
		/>
	);
}
