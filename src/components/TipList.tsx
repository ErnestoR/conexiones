import { type Puzzle, pictogramLabels } from "~/data/schema";
import type { Tip } from "~/game/tips";
import { entryName } from "./entryName";
import { TipIcon } from "./TipIcon";

/** Describes the two marked tiles to screen readers (`Tile`). */
export const PAIR_TIP_ID = "pair-tip";

/** What the second tip says; the board shows which two. */
export function pairTip(puzzle: Pick<Puzzle, "audience" | "tiles">): string {
	return puzzle.tiles === "pictogram"
		? `Los dos ${entryName(puzzle)} marcados van juntos`
		: "Las dos palabras marcadas van juntas";
}

function TipText({ tip, puzzle }: { tip: Tip; puzzle: Puzzle }) {
	switch (tip.kind) {
		case "clue":
			return <p>{tip.clue}</p>;
		case "pair": {
			const labels = pictogramLabels(puzzle);
			const names = tip.words.map((word) => labels?.[word] ?? word).join(", ");
			return (
				<p id={PAIR_TIP_ID}>
					{pairTip(puzzle)}
					{/* The board shows which two; a screen reader has to hear them. */}
					<span className="sr-only">: {names}</span>.
				</p>
			);
		}
		case "category":
			return (
				<p>
					Busca el grupo <strong>«{tip.category}»</strong>.
				</p>
			);
	}
}

/**
 * The tips in sight, oldest first. The live region is always there, so a new
 * tip is read out; restored ones must mount with it (see `key` in Game).
 */
export function TipList({
	tips,
	puzzle,
}: {
	tips: readonly Tip[];
	puzzle: Puzzle;
}) {
	return (
		<div aria-live="polite">
			{tips.length > 0 ? (
				<ul
					aria-label="Pistas"
					className="mt-4 space-y-2 rounded-lg border border-stone-300 px-4 py-3 text-sm dark:border-stone-700"
				>
					{tips.map((tip) => (
						<li
							className="animate-pop flex items-start gap-2 motion-reduce:animate-none"
							key={tip.kind}
						>
							<TipIcon className="mt-0.5 size-4 shrink-0" />
							<TipText puzzle={puzzle} tip={tip} />
						</li>
					))}
				</ul>
			) : null}
		</div>
	);
}
