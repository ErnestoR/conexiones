import { ClientOnly, createFileRoute, notFound } from "@tanstack/react-router";
import { Game } from "~/components/Game";
import { LockedPuzzle } from "~/components/LockedPuzzle";
import { Skeleton } from "~/components/Skeleton";
import { useHeadingFocus } from "~/components/useHeadingFocus";
import { useMonth } from "~/components/useMonth";
import { useToday } from "~/components/useToday";
import { WithPuzzles } from "~/components/WithPuzzles";
import { untilMonth } from "~/data/months";
import { kidsPuzzles, puzzleOf } from "~/data/puzzles";
import { monthFile, type PuzzleCard } from "~/data/schema";
import { dayName } from "~/game/calendar";
import { isOpen } from "~/game/daily";
import { headDownloads } from "~/headDownloads";

export const Route = createFileRoute("/ninos/$id")({
	loader: async ({ params }) => {
		const puzzle = kidsPuzzles.find(({ id }) => String(id) === params.id);
		if (!puzzle) throw notFound();
		await untilMonth(monthFile(puzzle));
		// Only these: what a loader returns is written into the built page, and no puzzle may be read there before its day.
		return { id: puzzle.id, tiles: puzzle.tiles };
	},
	head: ({ loaderData }) => ({
		meta: [{ title: "Conexiones para niños" }],
		...headDownloads(puzzleOf(Number(loaderData?.id))),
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
	const card = puzzleOf(id);
	return (
		<main className="page-opens:[view-transition-name:puzzle] mx-auto max-w-lg px-4 py-4">
			<ClientOnly fallback={<Skeleton />}>
				{card ? <PuzzleOfItsDay card={card} key={id} /> : null}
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
		<WithPuzzles cards={[card]} file={file}>
			{(day) =>
				day.map((puzzle) => (
					<Game
						day={day}
						heading={`Rompecabezas del ${dayName(puzzle.date)}`}
						key={puzzle.id}
						puzzle={puzzle}
					/>
				))
			}
		</WithPuzzles>
	);
}
