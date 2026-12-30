import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Game } from "~/components/Game";
import { LockedPuzzle } from "~/components/LockedPuzzle";
import { NewDayNotice } from "~/components/NewDayNotice";
import { Skeleton } from "~/components/Skeleton";
import { useHeadingFocus } from "~/components/useHeadingFocus";
import { useTomorrow } from "~/components/useMonth";
import { useDayInPlay, useToday } from "~/components/useToday";
import { WithPuzzles } from "~/components/WithPuzzles";
import { untilMonth } from "~/data/months";
import { puzzles } from "~/data/puzzles";
import { monthFile, type Puzzle } from "~/data/schema";
import { dayName } from "~/game/calendar";
import { currentDate, dayNumber, dayOf, puzzlesOn } from "~/game/daily";
import { firstUnfinished } from "~/game/progress";

/** `?numero=33`: which of the day's puzzles is on the board. */
interface HomeSearch {
	numero?: number;
}

export const Route = createFileRoute("/")({
	validateSearch: ({ numero }): HomeSearch =>
		Number.isInteger(numero) ? { numero: numero as number } : {},
	loader: () => {
		const date = currentDate(puzzles, dayNumber());
		return untilMonth(date ? monthFile({ date }) : undefined);
	},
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
	const today = useToday();
	const newest = currentDate(puzzles, today);
	const shown = `${date} ${numero}`;
	useHeadingFocus(shown);
	useTomorrow(puzzles, today);
	if (date === undefined) {
		const [next] = [...puzzles].sort((a, b) => a.date.localeCompare(b.date));
		return next ? (
			<LockedPuzzle puzzle={next} />
		) : (
			<p className="text-center">No hay rompecabezas disponibles.</p>
		);
	}
	return (
		<>
			<NewDayNotice onPlay={catchUp}>
				{newest !== undefined && newest > date
					? `¡Ya se abrieron los del ${dayName(newest)}!`
					: null}
			</NewDayNotice>
			{/* A number of another day, left in the URL overnight, is ignored. */}
			<WithPuzzles cards={puzzlesOn(puzzles, date)} file={monthFile({ date })}>
				{(ofDay) => (
					<DailyGame
						asked={ofDay.find(({ id }) => id === numero)}
						key={shown}
						ofDay={ofDay}
						today={day}
					/>
				)}
			</WithPuzzles>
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
			day={ofDay}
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
