import { DIFFICULTY_NAMES, type Group } from "~/data/schema";
import { DIFFICULTY_CLASSES } from "./levels";

interface SolvedGroupProps {
	group: Group;
	/** Glyph names of a pictogram puzzle: the bar shows the four glyphs and reads their names; null on a text puzzle. */
	labels: Readonly<Record<string, string>> | null;
	/** Grow in: set while the group's tiles are fading into this bar. */
	entering?: boolean;
}

export function SolvedGroup({
	group,
	labels,
	entering = false,
}: SolvedGroupProps) {
	return (
		<div
			className={`flex min-h-16 flex-col items-center justify-center rounded-lg px-3 text-center sm:min-h-20 ${DIFFICULTY_CLASSES[group.difficulty]} ${
				entering ? "animate-grow motion-reduce:animate-none" : ""
			}`}
		>
			{/* The bar says it with its color. */}
			<p className="sr-only">Grupo {DIFFICULTY_NAMES[group.difficulty]}</p>
			<p className="text-sm leading-[1.2] font-bold uppercase sm:text-base">
				{group.category}
			</p>
			{labels ? (
				<p className="mt-0.5">
					<span
						aria-hidden="true"
						className="font-emoji font-synthesis-none flex justify-center gap-3 text-2xl leading-none sm:text-3xl"
					>
						{group.words.map((word) => (
							<span key={word}>{word}</span>
						))}
					</span>
					<span className="sr-only">
						{group.words.map((word) => labels[word] ?? word).join(", ")}
					</span>
				</p>
			) : (
				<p className="text-xs leading-[1.2] uppercase sm:text-sm">
					{group.words.join(", ")}
				</p>
			)}
		</div>
	);
}
