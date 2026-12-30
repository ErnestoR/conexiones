import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { Game } from "~/components/Game";
import { LockedPuzzle } from "~/components/LockedPuzzle";
import { NewDayNotice } from "~/components/NewDayNotice";
import { Skeleton } from "~/components/Skeleton";
import { useHeadingFocus } from "~/components/useHeadingFocus";
import { useTomorrow } from "~/components/useMonth";
import { useDayInPlay, useToday } from "~/components/useToday";
import { WithPuzzles } from "~/components/WithPuzzles";
import { untilMonth } from "~/data/months";
import { kidsPuzzles } from "~/data/puzzles";
import { monthFile } from "~/data/schema";
import { dayName, longDayName } from "~/game/calendar";
import { currentDate, dateOf, dayNumber } from "~/game/daily";

const cardOn = (day: number) => {
	const date = currentDate(kidsPuzzles, day);
	return kidsPuzzles.find((card) => card.date === date);
};

export const Route = createFileRoute("/ninos/")({
	loader: () => {
		const card = cardOn(dayNumber());
		return untilMonth(card && monthFile(card));
	},
	head: () => ({ meta: [{ title: "Conexiones para niños" }] }),
	component: KidsHome,
});

function KidsHome() {
	return (
		<main className="page-opens:[view-transition-name:puzzle] mx-auto max-w-lg px-4 py-4">
			<ClientOnly fallback={<Skeleton />}>
				<KidsDaily />
			</ClientOnly>
		</main>
	);
}

/** The kids puzzle of the day or, when it has none, the latest one. */
function KidsDaily() {
	const { day, catchUp } = useDayInPlay();
	const today = useToday();
	const card = cardOn(day);
	const newest = currentDate(kidsPuzzles, today);
	useHeadingFocus(card?.date);
	useTomorrow(kidsPuzzles, today);
	if (!card) {
		const [first] = [...kidsPuzzles].sort((a, b) =>
			a.date.localeCompare(b.date),
		);
		return first ? (
			<LockedPuzzle puzzle={first} />
		) : (
			<p className="text-center">Todavía no hay rompecabezas para niños.</p>
		);
	}
	const isToday = card.date === dateOf(day);
	const more = kidsPuzzles.some(({ date }) => date > card.date);
	return (
		<>
			<NewDayNotice onPlay={catchUp}>
				{newest !== undefined && newest > card.date
					? `¡Ya se abrió el del ${dayName(newest)}!`
					: null}
			</NewDayNotice>
			<WithPuzzles cards={[card]} file={monthFile(card)}>
				{(day) =>
					day.map((puzzle) => (
						<Game
							day={day}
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
											¡Ya se abrieron todos! Por ahora no hay nuevos. Busca los
											que te faltan en{" "}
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
					))
				}
			</WithPuzzles>
		</>
	);
}
