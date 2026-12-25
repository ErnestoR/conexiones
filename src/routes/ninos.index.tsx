import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { Game } from "~/components/Game";
import { LockedPuzzle } from "~/components/LockedPuzzle";
import { NewDayNotice } from "~/components/NewDayNotice";
import { Skeleton } from "~/components/Skeleton";
import { useHeadingFocus } from "~/components/useHeadingFocus";
import { useDayInPlay, useToday } from "~/components/useToday";
import { kidsPuzzles } from "~/data/puzzles";
import { dayName, longDayName } from "~/game/calendar";
import { currentDate, dateOf } from "~/game/daily";

export const Route = createFileRoute("/ninos/")({
	head: () => ({ meta: [{ title: "Conexiones para niños" }] }),
	component: KidsHome,
});

function KidsHome() {
	return (
		<main className="mx-auto max-w-lg px-4 py-4">
			<ClientOnly fallback={<Skeleton />}>
				<KidsDaily />
			</ClientOnly>
		</main>
	);
}

/** The kids puzzle of the day or, when it has none, the latest one. */
function KidsDaily() {
	const { day, catchUp } = useDayInPlay();
	const date = currentDate(kidsPuzzles, day);
	const newest = currentDate(kidsPuzzles, useToday());
	useHeadingFocus(date);
	const puzzle = kidsPuzzles.find((p) => p.date === date);
	if (!puzzle) {
		const [first] = [...kidsPuzzles].sort((a, b) =>
			a.date.localeCompare(b.date),
		);
		return first ? (
			<LockedPuzzle puzzle={first} />
		) : (
			<p className="text-center">Todavía no hay rompecabezas para niños.</p>
		);
	}
	const isToday = puzzle.date === dateOf(day);
	const more = kidsPuzzles.some((p) => p.date > puzzle.date);
	return (
		<>
			{newest !== undefined && newest > puzzle.date ? (
				<NewDayNotice onPlay={catchUp}>
					¡Ya se abrió el del {dayName(newest)}!
				</NewDayNotice>
			) : null}
			<Game
				heading={
					isToday
						? "Rompecabezas de hoy"
						: `Rompecabezas del ${dayName(puzzle.date)}`
				}
				key={puzzle.id}
				note={
					<p className="text-sm font-semibold text-balance">
						{isToday ? (
							<span className="inline-block first-letter:uppercase">
								{longDayName(puzzle.date)}
							</span>
						) : more ? (
							"Hoy no hay uno nuevo. ¡Juega este!"
						) : (
							<>
								¡Ya se abrieron todos! Por ahora no hay nuevos. Busca los que te
								faltan en{" "}
								<Link className="underline" to="/ninos/dias">
									Días
								</Link>
								.
							</>
						)}
					</p>
				}
				puzzle={puzzle}
			/>
		</>
	);
}
