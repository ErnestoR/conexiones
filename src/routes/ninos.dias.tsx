import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { ResultsCalendar } from "~/components/ResultsCalendar";
import { useResets } from "~/components/reset";
import { useToday } from "~/components/useToday";
import { kidsPuzzles } from "~/data/puzzles";
import { hasMonth, isMonth, type Month, shownMonth } from "~/game/calendar";
import { progressOf } from "~/game/progress";

export const Route = createFileRoute("/ninos/dias")({
	// As in the archive: a wrong month is undefined, which shows the one of the latest puzzle.
	validateSearch: ({ mes }): { mes?: Month } => ({
		mes: isMonth(mes) ? mes : undefined,
	}),
	head: () => ({ meta: [{ title: "Conexiones para niños · Días" }] }),
	component: KidsDays,
});

function KidsDays() {
	return (
		<main className="mx-auto max-w-lg px-4 py-4">
			<h1 className="text-lg font-bold">Rompecabezas para niños</h1>
			<p className="mb-2 text-sm text-stone-600 dark:text-stone-400">
				Toca un día para jugar.
			</p>
			{/* The date and the results are this device's. */}
			<ClientOnly
				fallback={
					<div
						aria-busy="true"
						aria-label="Cargando"
						className="h-96 animate-pulse rounded-lg bg-stone-200 dark:bg-stone-700"
						role="status"
					/>
				}
			>
				<Results />
			</ClientOnly>
		</main>
	);
}

function Results() {
	const navigate = Route.useNavigate();
	const today = useToday();
	// What is saved is read again below.
	useResets();
	const { mes } = Route.useSearch();
	const dates = kidsPuzzles.map(({ date }) => date);
	const asked = mes !== undefined && hasMonth(dates, mes) ? mes : undefined;
	return (
		<ResultsCalendar
			kids
			month={shownMonth(kidsPuzzles, asked, today)}
			onMonth={(month) =>
				navigate({ search: { mes: month }, replace: true, resetScroll: false })
			}
			progressOf={progressOf}
			puzzles={kidsPuzzles}
			today={today}
		/>
	);
}
