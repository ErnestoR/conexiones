import type { Group } from "~/data/schema";
import { DIFFICULTY_CLASSES } from "./levels";

interface SolvedGroupProps {
	group: Group;
	/** Grow in: set while the group's tiles are fading into this bar. */
	entering?: boolean;
}

export function SolvedGroup({ group, entering = false }: SolvedGroupProps) {
	return (
		<div
			className={`flex h-16 flex-col items-center justify-center rounded-lg px-3 text-center sm:h-20 ${DIFFICULTY_CLASSES[group.difficulty]} ${
				entering ? "animate-grow motion-reduce:animate-none" : ""
			}`}
		>
			<p className="text-sm font-bold uppercase sm:text-base">
				{group.category}
			</p>
			<p className="text-xs uppercase sm:text-sm">{group.words.join(", ")}</p>
		</div>
	);
}
