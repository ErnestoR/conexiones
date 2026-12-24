import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { Game } from "~/components/Game";
import { useToday } from "~/components/useToday";
import { events, puzzles, rotation } from "~/data/puzzles";
import { dailyPuzzleId } from "~/game/daily";

export const Route = createFileRoute("/")({
	head: () => ({ meta: [{ title: "Conexiones · Rompecabezas de hoy" }] }),
	component: Home,
});

function Home() {
	return (
		<main className="mx-auto max-w-lg px-4 py-4">
			<ClientOnly fallback={<Skeleton />}>
				<DailyGame />
			</ClientOnly>
		</main>
	);
}

/** The daily puzzle depends on the player's local date, so it only renders on the client. */
function DailyGame() {
	const todayId = dailyPuzzleId(rotation, events, useToday());
	const puzzle = puzzles.find((p) => p.id === todayId);
	if (!puzzle)
		return <p className="text-center">No hay rompecabezas disponibles.</p>;
	return (
		<Game
			heading={`Rompecabezas de hoy · #${puzzle.id}`}
			key={puzzle.id}
			puzzle={puzzle}
		/>
	);
}

function Skeleton() {
	return (
		<div
			aria-busy="true"
			aria-label="Cargando"
			className="flex flex-col gap-4"
			role="status"
		>
			<div className="mx-auto h-6 w-48 animate-pulse rounded bg-stone-200 dark:bg-stone-700" />
			<div className="grid grid-cols-4 gap-2">
				{Array.from({ length: 16 }, (_, i) => (
					<div
						className="h-16 animate-pulse rounded-lg bg-stone-200 sm:h-20 dark:bg-stone-700"
						// biome-ignore lint/suspicious/noArrayIndexKey: placeholder tiles never reorder
						key={i}
					/>
				))}
			</div>
		</div>
	);
}
