import {
	ClientOnly,
	createFileRoute,
	Link,
	useNavigate,
} from "@tanstack/react-router";
import { type Ref, useRef } from "react";
import { DifficultyIndicator } from "~/components/DifficultyIndicator";
import { PICTOGRAM_CLASS, typeName } from "~/components/difficulty";
import { PictogramIcon } from "~/components/PictogramIcon";
import { RESULT_NAMES } from "~/components/ProgressMark";
import { ResultsCalendar } from "~/components/ResultsCalendar";
import { useResets } from "~/components/reset";
import { ThemeMark } from "~/components/ThemeMark";
import {
	archiveRow,
	DAY_ROWS,
	DAY_TITLE,
	TODAY_TINT,
} from "~/components/theme";
import { useArchiveScroll } from "~/components/useArchiveScroll";
import { useToday } from "~/components/useToday";
import { puzzles } from "~/data/puzzles";
import {
	ARCHIVE_FILTERS,
	type ArchiveFilter,
	type Puzzle,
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
import { type Progress, progressOf } from "~/game/progress";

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
		<main className="mx-auto max-w-lg px-4 py-4">
			<h1 className="mb-2 text-lg font-bold">Archivo</h1>
			{/* All of it depends on the date and the games saved on this device. */}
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
	const navigate = useNavigate({ from: Route.fullPath });
	const search = Route.useSearch();
	const today = useToday();
	// What is saved is read again below.
	useResets();
	const open = puzzles.filter((puzzle) => isOpen(puzzle, today));
	const progress = new Map(open.map((p) => [p.id, progressOf(p)] as const));
	const saved = (puzzle: Puzzle) => progress.get(puzzle.id) ?? "none";
	const selected = archiveFilter(search);
	const filtered = filterPuzzles(open, selected);
	const month = shownMonth(puzzles, search.mes, today);
	const days = puzzlesByDate(
		filtered.filter(({ date }) => monthOf(date) === month),
	);
	const todaysBlock = useRef<HTMLDivElement>(null);
	useArchiveScroll(todaysBlock);

	// From every month, not only the one in sight.
	const random = () => {
		const pick = randomPuzzle(filtered, (p) => saved(p) === "none");
		if (pick)
			navigate({ to: "/rompecabezas/$id", params: { id: String(pick.id) } });
	};

	return (
		<>
			<ResultsCalendar
				month={month}
				onMonth={(mes) =>
					navigate({
						search: (before) => ({ ...before, mes }),
						replace: true,
						resetScroll: false,
						state: { inPlace: true },
					})
				}
				progressOf={saved}
				puzzles={puzzles}
				today={today}
			/>
			{/* As tall as the screen, so that a month or a filter with few puzzles does not pull the page from under the player's finger. */}
			<section aria-labelledby="open-puzzles" className="min-h-dvh">
				<div className="mb-4 flex items-center justify-between gap-4">
					<h2 className="font-bold" id="open-puzzles">
						Rompecabezas abiertos
					</h2>
					<button
						className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-stone-50 hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
						disabled={filtered.length === 0}
						onClick={random}
						type="button"
					>
						Aleatorio
					</button>
				</div>
				{/* A segmented control over the URL: `?dificultad=<slug>`, nothing for `Todos`. */}
				<fieldset className="mb-4 flex flex-wrap gap-2">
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
									isToday={isToday}
									key={date}
									progressOf={saved}
									ref={isToday ? todaysBlock : undefined}
								/>
							);
						})}
					</div>
				)}
			</section>
		</>
	);
}

/** One day of the list: its title, and a row for each of its puzzles. Today's stands on a tint that goes past the rows, which stay in line with the other days'. */
function ArchiveDay({
	date,
	day,
	isToday,
	progressOf,
	ref,
}: {
	date: string;
	day: readonly Puzzle[];
	isToday: boolean;
	progressOf: (puzzle: Puzzle) => Progress;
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
								className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-3 group-first:rounded-t-[7px] group-last:rounded-b-[7px] sm:px-4 ${look.className}`}
								params={{ id: String(puzzle.id) }}
								style={look.style}
								to="/rompecabezas/$id"
							>
								<span className="flex flex-wrap items-center gap-2 font-semibold">
									<span className="whitespace-nowrap">
										Rompecabezas #{puzzle.id}
									</span>
									<DifficultyIndicator
										tier={puzzle.difficulty}
										tiles={puzzle.tiles}
									/>
									{puzzle.theme ? <ThemeMark theme={puzzle.theme} /> : null}
								</span>
								<span className="ml-auto text-sm whitespace-nowrap text-stone-600 dark:text-stone-400">
									<span aria-hidden="true">{ICONS[progress]}</span>{" "}
									{RESULT_NAMES[progress]}
								</span>
							</Link>
						</li>
					);
				})}
			</ol>
		</div>
	);
}
