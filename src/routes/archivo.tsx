import {
	createFileRoute,
	Link,
	useHydrated,
	useNavigate,
} from "@tanstack/react-router";
import { puzzles } from "~/data/puzzles";
import { dailyPuzzleIndex } from "~/game/daily";
import { type GameStatus, restoreGame, status } from "~/game/engine";
import { loadGame } from "~/game/storage";

export const Route = createFileRoute("/archivo")({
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

function progressOf(puzzleId: number): Progress {
	const puzzle = puzzles.find((p) => p.id === puzzleId);
	const saved = puzzle ? loadGame(puzzleId) : null;
	if (!puzzle || !saved) return "none";
	const game = restoreGame(puzzle, saved);
	if (game.guesses.length === 0) return "none";
	return status(game);
}

function Archive() {
	const hydrated = useHydrated();
	const navigate = useNavigate();
	const todayIndex = hydrated ? dailyPuzzleIndex(puzzles.length) : -1;
	const progress = new Map(
		hydrated ? puzzles.map((p) => [p.id, progressOf(p.id)] as const) : [],
	);

	const random = () => {
		const unplayed = puzzles.filter(
			(p) => (progress.get(p.id) ?? "none") === "none",
		);
		const pool = unplayed.length > 0 ? unplayed : puzzles;
		const pick = pool[Math.floor(Math.random() * pool.length)];
		if (pick)
			navigate({ to: "/rompecabezas/$id", params: { id: String(pick.id) } });
	};

	return (
		<main className="mx-auto max-w-lg px-4 py-4">
			<div className="mb-4 flex items-center justify-between gap-4">
				<h1 className="text-lg font-bold">Archivo</h1>
				<button
					className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-stone-50 hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
					onClick={random}
					type="button"
				>
					Aleatorio
				</button>
			</div>
			<ol className="divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
				{puzzles.map((puzzle, index) => {
					const label = LABELS[progress.get(puzzle.id) ?? "none"];
					return (
						<li key={puzzle.id}>
							<Link
								className="flex items-center justify-between px-4 py-3 hover:bg-stone-100 dark:hover:bg-stone-800"
								params={{ id: String(puzzle.id) }}
								to="/rompecabezas/$id"
							>
								<span className="font-semibold">
									Rompecabezas #{puzzle.id}
									{index === todayIndex ? (
										<span className="ml-2 rounded-full bg-amber-300 px-2 py-0.5 text-xs font-bold text-stone-900">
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
		</main>
	);
}
