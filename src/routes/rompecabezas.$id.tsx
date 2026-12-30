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
import { useMonth } from "~/components/useMonth";
import { useToday } from "~/components/useToday";
import { WithPuzzles } from "~/components/WithPuzzles";
import { untilMonth } from "~/data/months";
import { puzzleOf, puzzles } from "~/data/puzzles";
import { isKids, monthFile, type PuzzleCard } from "~/data/schema";
import { longDayName } from "~/game/calendar";
import { isOpen, puzzlesOn } from "~/game/daily";
import { headDownloads } from "~/headDownloads";

export const Route = createFileRoute("/rompecabezas/$id")({
	loader: async ({ params }) => {
		const id = /^\d+$/.test(params.id) ? Number(params.id) : Number.NaN;
		const puzzle = puzzleOf(id);
		if (!puzzle) throw notFound();
		if (isKids(puzzle))
			throw redirect({ to: "/ninos/$id", params, replace: true });
		await untilMonth(monthFile(puzzle));
		// Only these: what a loader returns is written into the built page, and no puzzle may be read there before its day.
		return { id, tiles: puzzle.tiles };
	},
	head: ({ loaderData }) => ({
		meta: [
			{ title: loaderData ? `Conexiones #${loaderData.id}` : "Conexiones" },
		],
		...headDownloads(puzzleOf(Number(loaderData?.id))),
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
	const card = puzzleOf(Route.useLoaderData().id);
	return (
		<main className="page-opens:[view-transition-name:puzzle] mx-auto max-w-lg px-4 py-4">
			<ClientOnly fallback={<Skeleton />}>
				{card ? <PuzzleOfItsDay card={card} key={card.id} /> : null}
			</ClientOnly>
		</main>
	);
}

/** Closed until the puzzle's date begins where the player is, also with the page open. */
function PuzzleOfItsDay({ card }: { card: PuzzleCard }) {
	const open = isOpen(card, useToday());
	const file = monthFile(card);
	// Also while it is closed, so that midnight finds its words here.
	useMonth(file, false);
	useHeadingFocus(open);
	if (!open) return <LockedPuzzle puzzle={card} />;
	return (
		<WithPuzzles cards={puzzlesOn(puzzles, card.date)} file={file}>
			{(day) => {
				const puzzle = day.find(({ id }) => id === card.id);
				return puzzle ? (
					<Game
						day={day}
						heading="Rompecabezas"
						note={
							<p className="text-sm font-semibold first-letter:uppercase">
								{longDayName(puzzle.date)}
							</p>
						}
						puzzle={puzzle}
					/>
				) : null;
			}}
		</WithPuzzles>
	);
}
