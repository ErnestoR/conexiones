import {
	createFileRoute,
	Link,
	useHydrated,
	useNavigate,
} from "@tanstack/react-router";
import { z } from "zod";
import { DifficultyIndicator } from "~/components/DifficultyIndicator";
import { puzzles } from "~/data/puzzles";
import {
	DIFFICULTY_TIERS,
	type DifficultyTier,
	TIER_NAMES,
	TIER_SLUG_VALUES,
	TIER_SLUGS,
	type TierSlug,
} from "~/data/schema";
import { filterByTier, randomPuzzle, tierFromSlug } from "~/game/archive";
import { dailyPuzzleIndex } from "~/game/daily";
import { type GameStatus, restoreGame, status } from "~/game/engine";
import { loadGame } from "~/game/storage";

/** `?dificultad=facil|media|dificil`; anything else means every puzzle. */
const searchSchema = z.object({
	dificultad: z.enum(TIER_SLUG_VALUES).optional().catch(undefined),
});
type ArchiveSearch = { dificultad?: TierSlug };

export const Route = createFileRoute("/archivo")({
	// An unknown value validates to no key at all, so the `Todos` chip's empty search matches exactly.
	validateSearch: (search): ArchiveSearch => {
		const { dificultad } = searchSchema.parse(search);
		return dificultad ? { dificultad } : {};
	},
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

const FILTERS: { label: string; tier: DifficultyTier | null }[] = [
	{ label: "Todos", tier: null },
	...DIFFICULTY_TIERS.map((tier) => ({
		label: capitalize(TIER_NAMES[tier]),
		tier,
	})),
];

function capitalize(word: string): string {
	return word.charAt(0).toLocaleUpperCase("es") + word.slice(1);
}

function progressOf(puzzleId: number): Progress {
	const puzzle = puzzles.find((p) => p.id === puzzleId);
	const saved = puzzle ? loadGame(puzzleId) : null;
	if (!puzzle || !saved) return "none";
	const game = restoreGame(puzzle, saved);
	if (game.guesses.length === 0) return "none";
	return status(game);
}

const chip =
	"rounded-full border border-stone-300 px-3 py-1 font-medium text-sm hover:bg-stone-200 aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-stone-50 aria-pressed:hover:bg-stone-700 dark:border-stone-700 dark:hover:bg-stone-800 dark:aria-pressed:border-stone-100 dark:aria-pressed:bg-stone-100 dark:aria-pressed:text-stone-900 dark:aria-pressed:hover:bg-stone-300";

function Archive() {
	const hydrated = useHydrated();
	const navigate = useNavigate();
	const { dificultad } = Route.useSearch();
	// The prerendered page knows no filter, saved progress or local date, and
	// the crawler needs every puzzle link in it: all three wait for hydration.
	const selected = hydrated ? tierFromSlug(dificultad) : null;
	const shown = filterByTier(puzzles, selected);
	const todayId = hydrated
		? puzzles[dailyPuzzleIndex(puzzles.length)]?.id
		: undefined;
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
				<legend className="sr-only">Filtrar por dificultad</legend>
				{FILTERS.map(({ label, tier }) => (
					<button
						aria-pressed={tier === selected}
						className={chip}
						key={label}
						onClick={() =>
							navigate({
								to: "/archivo",
								search: tier === null ? {} : { dificultad: TIER_SLUGS[tier] },
							})
						}
						type="button"
					>
						{label}
					</button>
				))}
			</fieldset>
			{shown.length === 0 && selected !== null ? (
				<p className="rounded-lg border border-dashed border-stone-300 px-4 py-8 text-center text-stone-600 dark:border-stone-700 dark:text-stone-400">
					Todavía no hay rompecabezas de dificultad {TIER_NAMES[selected]}.
				</p>
			) : (
				<ol
					aria-label="Rompecabezas"
					className="divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800"
				>
					{shown.map((puzzle) => {
						const label = LABELS[progress.get(puzzle.id) ?? "none"];
						return (
							<li key={puzzle.id}>
								<Link
									className="flex items-center justify-between px-4 py-3 hover:bg-stone-100 dark:hover:bg-stone-800"
									params={{ id: String(puzzle.id) }}
									to="/rompecabezas/$id"
								>
									<span className="flex flex-wrap items-center gap-2 font-semibold">
										<span className="whitespace-nowrap">
											Rompecabezas #{puzzle.id}
										</span>
										<DifficultyIndicator tier={puzzle.difficulty} />
										{puzzle.tiles === "pictogram" ? (
											<span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-bold text-stone-700 dark:bg-stone-700 dark:text-stone-200">
												Pictogramas
											</span>
										) : null}
										{puzzle.id === todayId ? (
											<span className="rounded-full bg-amber-300 px-2 py-0.5 text-xs font-bold text-stone-900">
												Hoy
											</span>
										) : null}
									</span>
									<span className="text-sm text-stone-600 dark:text-stone-400">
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
