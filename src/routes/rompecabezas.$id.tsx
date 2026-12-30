import {
	ClientOnly,
	createFileRoute,
	notFound,
	redirect,
} from "@tanstack/react-router";
import { Game } from "~/components/Game";
import { LockedPuzzle } from "~/components/LockedPuzzle";
import { Skeleton } from "~/components/Skeleton";
import { useHeadingFocus } from "~/components/useHeadingFocus";
import { useToday } from "~/components/useToday";
import { puzzleOf } from "~/data/puzzles";
import { isKids, type Puzzle } from "~/data/schema";
import { longDayName } from "~/game/calendar";
import { isOpen } from "~/game/daily";
import { puzzleLinks } from "~/pictogramFont";

export const Route = createFileRoute("/rompecabezas/$id")({
	loader: ({ params }) => {
		const id = /^\d+$/.test(params.id) ? Number(params.id) : Number.NaN;
		const puzzle = puzzleOf(id);
		if (!puzzle) throw notFound();
		if (isKids(puzzle))
			throw redirect({ to: "/ninos/$id", params, replace: true });
		// Only these: what a loader returns is written into the built page, and no puzzle may be read there before its day.
		return { id, tiles: puzzle.tiles };
	},
	head: ({ loaderData }) => ({
		meta: [
			{ title: loaderData ? `Conexiones #${loaderData.id}` : "Conexiones" },
		],
		links: puzzleLinks(loaderData?.tiles),
	}),
	notFoundComponent: () => (
		<main className="mx-auto max-w-lg p-6 text-center">
			<h1 className="text-2xl font-bold">Ese rompecabezas no existe</h1>
			<p className="mt-2">En «Archivo» están todos los que ya se abrieron.</p>
		</main>
	),
	component: PuzzlePage,
});

function PuzzlePage() {
	const puzzle = puzzleOf(Route.useLoaderData().id);
	return (
		<main className="mx-auto max-w-lg px-4 py-4">
			<ClientOnly fallback={<Skeleton />}>
				{puzzle ? <PuzzleOfItsDay key={puzzle.id} puzzle={puzzle} /> : null}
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
			heading={`Rompecabezas #${puzzle.id}`}
			note={
				<p className="text-sm font-semibold first-letter:uppercase">
					{longDayName(puzzle.date)}
				</p>
			}
			puzzle={puzzle}
		/>
	);
}
