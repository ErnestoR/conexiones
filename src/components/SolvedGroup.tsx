import type { Group } from "~/data/schema";
import { DIFFICULTY_CLASSES } from "./levels";

export function SolvedGroup({ group }: { group: Group }) {
	return (
		<div
			className={`animate-pop flex h-16 flex-col items-center justify-center rounded-lg px-3 text-center sm:h-20 ${DIFFICULTY_CLASSES[group.difficulty]}`}
		>
			<p className="text-sm font-bold uppercase sm:text-base">
				{group.category}
			</p>
			<p className="text-xs uppercase sm:text-sm">{group.words.join(", ")}</p>
		</div>
	);
}
