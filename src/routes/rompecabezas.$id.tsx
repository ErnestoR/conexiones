import { createFileRoute, notFound } from "@tanstack/react-router";
import { Game } from "~/components/Game";
import { puzzles } from "~/data/puzzles";
import { pictogramFontUrls } from "~/pictogramFont";

export const Route = createFileRoute("/rompecabezas/$id")({
	loader: ({ params }) => {
		const id = /^\d+$/.test(params.id) ? Number(params.id) : Number.NaN;
		const puzzle = puzzles.find((p) => p.id === id);
		if (!puzzle) throw notFound();
		return { puzzle };
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData
					? `Conexiones #${loaderData.puzzle.id}`
					: "Conexiones",
			},
		],
		// The glyph font starts downloading with the page, not after the stylesheet asks for it.
		links:
			loaderData?.puzzle.tiles === "pictogram"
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
	const { puzzle } = Route.useLoaderData();
	return (
		<main className="mx-auto max-w-lg px-4 py-4">
			<Game
				heading={`Rompecabezas #${puzzle.id}`}
				key={puzzle.id}
				puzzle={puzzle}
			/>
		</main>
	);
}
