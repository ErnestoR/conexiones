import { ClientOnly, createFileRoute, notFound } from "@tanstack/react-router";
import { Game } from "~/components/Game";
import { LockedPuzzle } from "~/components/LockedPuzzle";
import { Skeleton } from "~/components/Skeleton";
import { useHeadingFocus } from "~/components/useHeadingFocus";
import { useToday } from "~/components/useToday";
import { kidsPuzzles } from "~/data/puzzles";
import type { Puzzle } from "~/data/schema";
import { dayName } from "~/game/calendar";
import { isOpen } from "~/game/daily";
import { puzzleLinks } from "~/pictogramFont";

export const Route = createFileRoute("/ninos/$id")({
	loader: ({ params }) => {
		const puzzle = kidsPuzzles.find(({ id }) => String(id) === params.id);
		if (!puzzle) throw notFound();
		// Only these: what a loader returns is written into the built page, and no puzzle may be read there before its day.
		return { id: puzzle.id, tiles: puzzle.tiles };
	},
	head: ({ loaderData }) => ({
		meta: [{ title: "Conexiones para niños" }],
		links: puzzleLinks(loaderData?.tiles),
	}),
	notFoundComponent: () => (
		<main className="mx-auto max-w-lg p-6 text-center">
			<h1 className="text-2xl font-bold">Ese rompecabezas no existe</h1>
			<p className="mt-2">En «Días» están todos los que ya se abrieron.</p>
		</main>
	),
	component: KidsPuzzlePage,
});

function KidsPuzzlePage() {
	const { id } = Route.useLoaderData();
	const puzzle = kidsPuzzles.find((p) => p.id === id);
	return (
		<main className="mx-auto max-w-lg px-4 py-4">
			<ClientOnly fallback={<Skeleton />}>
				{puzzle ? <PuzzleOfItsDay key={id} puzzle={puzzle} /> : null}
			</ClientOnly>
		</main>
	);
}

/** Closed until the puzzle's date begins where the player is, also with the page open. */
function PuzzleOfItsDay({ puzzle }: { puzzle: Puzzle }) {
	const open = isOpen(puzzle, useToday());
	useHeadingFocus(open);
	if (!open) return <LockedPuzzle puzzle={puzzle} />;
	return (
		<Game
			heading={`Rompecabezas del ${dayName(puzzle.date)}`}
			puzzle={puzzle}
		/>
	);
}
