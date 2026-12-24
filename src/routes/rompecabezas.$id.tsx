import { ClientOnly, createFileRoute, notFound } from "@tanstack/react-router";
import { Game } from "~/components/Game";
import { LockedPuzzle } from "~/components/LockedPuzzle";
import { Skeleton } from "~/components/Skeleton";
import { useHeadingFocus } from "~/components/useHeadingFocus";
import { useToday } from "~/components/useToday";
import { puzzleOf, puzzles } from "~/data/puzzles";
import type { Puzzle } from "~/data/schema";
import { longDayName } from "~/game/calendar";
import { isOpen } from "~/game/daily";
import { pictogramFontUrls } from "~/pictogramFont";

export const Route = createFileRoute("/rompecabezas/$id")({
	loader: ({ params }) => {
		const id = /^\d+$/.test(params.id) ? Number(params.id) : Number.NaN;
		const puzzle = puzzleOf(id);
		if (!puzzle) throw notFound();
		// Only these: what a loader returns is written into the built page, and no puzzle may be read there before its day.
		return { id, tiles: puzzle.tiles };
	},
	head: ({ loaderData }) => ({
		meta: [
			{ title: loaderData ? `Conexiones #${loaderData.id}` : "Conexiones" },
		],
		// The glyph font starts downloading with the page, not after the stylesheet asks for it.
		links:
			loaderData?.tiles === "pictogram"
				? pictogramFontUrls.map((href) => ({
						rel: "preload",
						as: "font",
						type: "font/woff2",
						href,
						crossOrigin: "anonymous" as const,
					}))
				: [],
	}),
	notFoundComponent: () => (
		<main className="mx-auto max-w-lg p-6 text-center">
			<h1 className="text-2xl font-bold">Ese rompecabezas no existe</h1>
			<p className="mt-2">
				Hay {puzzles.length} rompecabezas, numerados del 1 al {puzzles.length}.
			</p>
		</main>
	),
	component: PuzzlePage,
});

function PuzzlePage() {
	const puzzle = puzzleOf(Route.useLoaderData().id);
	useHeadingFocus(puzzle?.id);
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
	if (!isOpen(puzzle, useToday())) return <LockedPuzzle puzzle={puzzle} />;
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
