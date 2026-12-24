import {
	createFileRoute,
	Link,
	useHydrated,
	useNavigate,
} from "@tanstack/react-router";
import { DifficultyIndicator } from "~/components/DifficultyIndicator";
import { PICTOGRAM_CLASS, PICTOGRAM_NAME } from "~/components/difficulty";
import { PictogramIcon } from "~/components/PictogramIcon";
import { ThemeMark } from "~/components/ThemeMark";
import { archiveRow } from "~/components/theme";
import { useToday } from "~/components/useToday";
import { events, puzzles, rotation } from "~/data/puzzles";
import { ARCHIVE_FILTERS, type ArchiveFilter, TIER_NAMES } from "~/data/schema";
import {
	type ArchiveSearch,
	archiveFilter,
	archiveSearch,
	filterPuzzles,
	randomPuzzle,
} from "~/game/archive";
import { dailyPuzzleId } from "~/game/daily";
import { type GameStatus, restoreGame, status } from "~/game/engine";
import { loadGame } from "~/game/storage";

export const Route = createFileRoute("/archivo")({
	// An unknown value validates to no key at all, so the `Todos` chip's empty search matches exactly.
	validateSearch: (search): ArchiveSearch =>
		archiveSearch(archiveFilter(search)),
	head: () => ({ meta: [{ title: "Conexiones · Archivo" }] }),
	component: Archive,
});

type Progress = "none" | "playing" | GameStatus;

const LABELS: Record<Progress, { text: string; icon: string }> = {
	none: { text: "Sin jugar", icon: "·" },
	playing: { text: "En curso", icon: "⏳" },
	won: { text: "Resuelto", icon: "✅" },
	lost: { text: "Fallido", icon: "❌" },
};

const CHIPS = [null, ...ARCHIVE_FILTERS] as const;

function chipLabel(filter: ArchiveFilter | null): string {
	if (filter === null) return "Todos";
	if (filter === "pictogram") return PICTOGRAM_NAME;
	const name = TIER_NAMES[filter];
	return name.charAt(0).toLocaleUpperCase("es") + name.slice(1);
}

function emptyText(filter: ArchiveFilter): string {
	return filter === "pictogram"
		? "Todavía no hay rompecabezas de pictogramas."
		: `Todavía no hay rompecabezas de dificultad ${TIER_NAMES[filter]}.`;
}

function progressOf(puzzleId: number): Progress {
	const puzzle = puzzles.find((p) => p.id === puzzleId);
	const saved = puzzle ? loadGame(puzzleId) : null;
	if (!puzzle || !saved) return "none";
	const game = restoreGame(puzzle, saved);
	if (game.guesses.length === 0 && game.tips.length === 0) return "none";
	return status(game);
}

const chip =
	"inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-stone-300 px-3.5 font-medium text-sm hover:bg-stone-200 aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-stone-50 aria-pressed:hover:bg-stone-700 dark:border-stone-700 dark:hover:bg-stone-800 dark:aria-pressed:border-stone-100 dark:aria-pressed:bg-stone-100 dark:aria-pressed:text-stone-900 dark:aria-pressed:hover:bg-stone-300";

function Archive() {
	const hydrated = useHydrated();
	const navigate = useNavigate();
	const search = Route.useSearch();
	const today = useToday();
	// The prerendered page knows no filter, saved progress or local date, and
	// the crawler needs every puzzle link in it: all three wait for hydration.
	const selected = hydrated ? archiveFilter(search) : null;
	const shown = filterPuzzles(puzzles, selected);
	const todayId = hydrated ? dailyPuzzleId(rotation, events, today) : undefined;
	const progress = new Map(
		hydrated ? puzzles.map((p) => [p.id, progressOf(p.id)] as const) : [],
	);

	const random = () => {
		const pick = randomPuzzle(
			shown,
			(p) => (progress.get(p.id) ?? "none") === "none",
		);
		if (pick)
			navigate({ to: "/rompecabezas/$id", params: { id: String(pick.id) } });
	};

	return (
		<main className="mx-auto max-w-lg px-4 py-4">
			<div className="mb-4 flex items-center justify-between gap-4">
				<h1 className="text-lg font-bold">Archivo</h1>
				<button
					className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-stone-50 hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
					disabled={shown.length === 0}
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
							navigate({ to: "/archivo", search: archiveSearch(filter) })
						}
						type="button"
					>
						{filter === "pictogram" ? (
							<PictogramIcon
								className={`size-[18px] ${filter === selected ? "" : PICTOGRAM_CLASS}`}
							/>
						) : null}
						{chipLabel(filter)}
					</button>
				))}
			</fieldset>
			{shown.length === 0 && selected !== null ? (
				<p className="rounded-lg border border-dashed border-stone-300 px-4 py-8 text-center text-stone-600 dark:border-stone-700 dark:text-stone-400">
					{emptyText(selected)}
				</p>
			) : (
				<ol
					aria-label="Rompecabezas"
					className="divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800"
				>
					{shown.map((puzzle) => {
						const label = LABELS[progress.get(puzzle.id) ?? "none"];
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
										{puzzle.id === todayId ? (
											<span className="rounded-full bg-amber-300 px-2 py-0.5 text-xs font-bold text-stone-900">
												Hoy
											</span>
										) : null}
									</span>
									<span className="ml-auto text-sm whitespace-nowrap text-stone-600 dark:text-stone-400">
										<span aria-hidden="true">{label.icon}</span> {label.text}
									</span>
								</Link>
							</li>
						);
					})}
				</ol>
			)}
		</main>
	);
}
