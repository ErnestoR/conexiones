import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { ResultsFailed } from "~/components/LoadFailed";
import { ResultsCalendar } from "~/components/ResultsCalendar";
import { SkeletonBlock } from "~/components/Skeleton";
import { useOpening, useResults } from "~/components/useResults";
import { useToday } from "~/components/useToday";
import { kidsPuzzles } from "~/data/puzzles";
import { hasMonth, isMonth, type Month, shownMonth } from "~/game/calendar";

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
			<ClientOnly fallback={<SkeletonBlock />}>
				<Results />
			</ClientOnly>
		</main>
	);
}

function Results() {
	const navigate = Route.useNavigate();
	const today = useToday();
	const { mes } = Route.useSearch();
	const dates = kidsPuzzles.map(({ date }) => date);
	const asked = mes !== undefined && hasMonth(dates, mes) ? mes : undefined;
	const month = shownMonth(kidsPuzzles, asked, today);
	const results = useResults(kidsPuzzles, month, true);
	const opening = useOpening(results);
	if (opening) return <SkeletonBlock />;
	return (
		<>
			<ResultsCalendar
				kids
				month={month}
				onMonth={(month) =>
					navigate({
						search: { mes: month },
						replace: true,
						resetScroll: false,
					})
				}
				progressOf={results.progressOf}
				puzzles={kidsPuzzles}
				today={today}
			/>
			<ResultsFailed results={results} />
		</>
	);
}
