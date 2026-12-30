import {
	ClientOnly,
	createFileRoute,
	Link,
	useNavigate,
} from "@tanstack/react-router";
import { type Ref, useRef } from "react";
import { useArchiveKeys } from "~/components/archiveKeys";
import { DifficultyIndicator } from "~/components/DifficultyIndicator";
import { PICTOGRAM_CLASS, typeName } from "~/components/difficulty";
import { ResultsFailed } from "~/components/LoadFailed";
import { Part } from "~/components/Part";
import { PictogramIcon } from "~/components/PictogramIcon";
import { RESULT_NAMES, UNKNOWN_RESULT } from "~/components/ProgressMark";
import { opens } from "~/components/pageChanges";
import { pressable } from "~/components/pressable";
import { ResultsCalendar } from "~/components/ResultsCalendar";
import { SkeletonBlock } from "~/components/Skeleton";
import { ThemeMark } from "~/components/ThemeMark";
import {
	archiveRow,
	DAY_ROWS,
	DAY_TITLE,
	TODAY_TINT,
} from "~/components/theme";
import { useArchiveScroll } from "~/components/useArchiveScroll";
import { focusHeading } from "~/components/useHeadingFocus";
import { type Results, useResults } from "~/components/useResults";
import { useToday } from "~/components/useToday";
import { puzzles } from "~/data/puzzles";
import {
	ARCHIVE_FILTERS,
	type ArchiveFilter,
	type PuzzleCard,
	TIER_NAMES,
} from "~/data/schema";
import {
	type ArchiveSearch,
	archiveFilter,
	archiveSearch,
	filterPuzzles,
	puzzlesByDate,
	randomPuzzle,
} from "~/game/archive";
import {
	isMonth,
	longDayName,
	type Month,
	monthName,
	monthOf,
	shownMonth,
} from "~/game/calendar";
import { dateOf, isOpen } from "~/game/daily";
import { isStarted, type Progress } from "~/game/progress";

export const Route = createFileRoute("/archivo")({
	// The router puts back what the URL had for a key that is left out, so a
	// wrong month is undefined, which shows the one with the latest puzzles.
	validateSearch: (search): ArchiveSearch => ({
		...archiveSearch(archiveFilter(search)),
		mes: isMonth(search.mes) ? search.mes : undefined,
	}),
	head: () => ({ meta: [{ title: "Conexiones · Archivo" }] }),
	component: Archive,
});

const ICONS: Record<Progress, string> = {
	none: "·",
	playing: "⏳",
	won: "✅",
	lost: "❌",
};

/** Room for the widest result of a puzzle that has been played, from before it is known: when it arrives, no row grows by a line under the player's finger. */
const WIDEST_RESULT =
	"before:invisible before:block before:h-0 before:content-['✅_Resuelto']";

const CHIPS = [null, ...ARCHIVE_FILTERS] as const;

function emptyText(filter: ArchiveFilter | null, month: Month): string {
	const kind =
		filter === null
			? ""
			: filter === "pictogram"
				? " de pictogramas"
				: ` de dificultad ${TIER_NAMES[filter]}`;
	return `No hay rompecabezas abiertos${kind} en ${monthName(month)}.`;
}

const chip =
	"inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-stone-300 px-3.5 font-medium text-sm hover:bg-stone-200 aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-stone-50 aria-pressed:hover:bg-stone-700 aria-pressed:forced-color-adjust-none dark:border-stone-700 dark:hover:bg-stone-800 dark:aria-pressed:border-stone-100 dark:aria-pressed:bg-stone-100 dark:aria-pressed:text-stone-900 dark:aria-pressed:hover:bg-stone-300";

function Archive() {
	return (
		<main className="mx-auto max-w-lg px-[min(--spacing(4),5vw)] py-4">
			<h1 className="mb-2 text-lg font-bold">Archivo</h1>
			{/* All of it depends on the date and the games saved on this device. */}
			<ClientOnly fallback={<SkeletonBlock />}>
				<Months />
			</ClientOnly>
		</main>
	);
}

function Months() {
	const navigate = useNavigate({ from: Route.fullPath });
	const search = Route.useSearch();
	const today = useToday();
	const month = shownMonth(puzzles, search.mes, today);
	const results = useResults(puzzles, month);
	const selected = archiveFilter(search);
	const open = puzzles.filter((puzzle) => isOpen(puzzle, today));
	const filtered = filterPuzzles(open, selected);
	const days = puzzlesByDate(
		filtered.filter(({ date }) => monthOf(date) === month),
	);
	const todaysBlock = useRef<HTMLDivElement>(null);
	useArchiveScroll(todaysBlock);
	const { list, entry, keys } = useArchiveKeys(
		days.flatMap(({ day }) => day.map(({ id }) => id)),
	);

	// From every month, not only the one in sight.
	const random = () => {
		const pick = randomPuzzle(filtered, ({ id }) => !isStarted(id));
		if (pick)
			navigate({ to: "/rompecabezas/$id", params: { id: String(pick.id) } });
	};

	return (
		<div {...keys}>
			<Part
				instead={
					<p className="mb-4" role="alert">
						No pudimos mostrar el calendario. Lo demás sigue funcionando.
					</p>
				}
				onError={focusHeading}
			>
				<ResultsCalendar
					month={month}
					onMonth={(mes, slide) =>
						navigate({
							search: (before) => ({ ...before, mes }),
							replace: true,
							resetScroll: false,
							state: { inPlace: true, slide },
						})
					}
					progressOf={results.progressOf}
					puzzles={puzzles}
					today={today}
				/>
			</Part>
			{/* As tall as the screen, so that a month or a filter with few puzzles does not pull the page from under the player's finger. */}
			<section
				aria-labelledby="open-puzzles"
				className="page-slides:[view-transition-name:list] min-h-dvh"
				ref={list}
			>
				<div className="page-slides:[view-transition-name:about] mb-4 flex flex-wrap items-center gap-4">
					<h2 className="flex-1 font-bold" id="open-puzzles">
						Rompecabezas abiertos
					</h2>
					<button
						className="min-h-10 rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-stone-50 hover:bg-stone-700 aria-disabled:cursor-not-allowed aria-disabled:bg-stone-900/40 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300 dark:aria-disabled:bg-stone-100/40"
						{...pressable(filtered.length === 0, random)}
						type="button"
					>
						Aleatorio
					</button>
				</div>
				{/* A segmented control over the URL: `?dificultad=<slug>`, nothing for `Todos`. */}
				<fieldset className="page-slides:[view-transition-name:filters] mb-4 flex flex-wrap gap-2">
					<legend className="sr-only">Filtrar rompecabezas</legend>
					{CHIPS.map((filter) => (
						<button
							aria-pressed={filter === selected}
							className={chip}
							key={filter ?? "all"}
							onClick={() =>
								navigate({
									search: ({ mes }) => ({ ...archiveSearch(filter), mes }),
									resetScroll: false,
									state: { inPlace: true },
								})
							}
							type="button"
						>
							{filter === "pictogram" ? (
								<PictogramIcon
									className={`size-[18px] ${filter === selected ? "" : PICTOGRAM_CLASS}`}
								/>
							) : null}
							{filter === null ? "Todos" : typeName(filter)}
						</button>
					))}
				</fieldset>
				{/* Always there, because a screen reader only hears what changes in it. */}
				<div role="status">
					{days.length === 0 ? (
						<p className="rounded-lg border border-dashed border-stone-300 px-4 py-8 text-center text-stone-600 dark:border-stone-700 dark:text-stone-400">
							{emptyText(selected, month)}
						</p>
					) : null}
				</div>
				{days.length === 0 ? null : (
					<div className="space-y-4">
						{days.map(({ date, day }) => {
							const isToday = date === dateOf(today);
							return (
								<ArchiveDay
									date={date}
									day={day}
									entry={entry}
									isToday={isToday}
									key={date}
									progressOf={results.progressOf}
									ref={isToday ? todaysBlock : undefined}
								/>
							);
						})}
					</div>
				)}
			</section>
			<ResultsFailed results={results} />
		</div>
	);
}

/** One day of the list: its title, and a row for each of its puzzles. Today's stands on a tint that goes past the rows, which stay in line with the other days'. */
function ArchiveDay({
	date,
	day,
	entry,
	isToday,
	progressOf,
	ref,
}: {
	date: string;
	day: readonly PuzzleCard[];
	/** The number of the puzzle that is the one stop of `Tab` in the list. */
	entry: number | undefined;
	isToday: boolean;
	progressOf: Results["progressOf"];
	ref: Ref<HTMLDivElement> | undefined;
}) {
	const title = `day-${date}`;
	return (
		<div
			className={
				isToday
					? `-mx-2 scroll-mb-[calc(1rem+env(safe-area-inset-bottom))] rounded-xl p-2 ${TODAY_TINT}`
					: undefined
			}
			ref={ref}
		>
			<h3
				className={`mb-1.5 text-sm first-letter:uppercase ${DAY_TITLE}`}
				id={title}
			>
				{longDayName(date)}{" "}
				{isToday ? (
					<span className="ml-1 rounded-full bg-amber-300 px-2 py-0.5 text-xs font-bold text-stone-900">
						Hoy
					</span>
				) : null}
			</h3>
			<ol
				aria-labelledby={title}
				className={`divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800 ${DAY_ROWS}`}
			>
				{day.map((puzzle) => {
					const progress = progressOf(puzzle);
					const look = archiveRow(puzzle.theme);
					return (
						<li className="group" key={puzzle.id}>
							{/* The status never breaks: when a row runs out of width it drops, whole, to a second line. */}
							<Link
								{...opens(String(puzzle.id))}
								className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-3 group-first:scroll-mt-[calc(2.75rem+env(safe-area-inset-top))] group-first:rounded-t-[7px] group-last:rounded-b-[7px] sm:px-4 ${look.className}`}
								params={{ id: String(puzzle.id) }}
								style={look.style}
								tabIndex={puzzle.id === entry ? 0 : -1}
								to="/rompecabezas/$id"
							>
								<span className="flex flex-wrap items-center gap-2 font-semibold">
									<span>Rompecabezas #{puzzle.id}</span>
									<DifficultyIndicator
										tier={puzzle.difficulty}
										tiles={puzzle.tiles}
									/>
									{puzzle.theme ? <ThemeMark theme={puzzle.theme} /> : null}
								</span>
								<span
									className={`ml-auto text-right text-sm whitespace-nowrap text-stone-600 dark:text-stone-400 ${progress === "none" ? "" : WIDEST_RESULT}`}
								>
									{progress ? (
										<>
											<span aria-hidden="true">{ICONS[progress]}</span>{" "}
											{RESULT_NAMES[progress]}
										</>
									) : (
										UNKNOWN_RESULT
									)}
								</span>
							</Link>
						</li>
					);
				})}
			</ol>
		</div>
	);
}
