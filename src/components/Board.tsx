import type { Group } from "~/data/schema";
import { SolvedGroup } from "./SolvedGroup";
import { Tile } from "./Tile";

interface BoardProps {
	solved: readonly Group[];
	words: readonly string[];
	selected: readonly string[];
	shaking: boolean;
	disabled: boolean;
	onToggle: (word: string) => void;
}

export function Board({
	solved,
	words,
	selected,
	shaking,
	disabled,
	onToggle,
}: BoardProps) {
	return (
		<section aria-label="Tablero" className="grid grid-cols-4 gap-2">
			{solved.map((group) => (
				<div className="col-span-4" key={group.category}>
					<SolvedGroup group={group} />
				</div>
			))}
			{words.map((word) => (
				<Tile
					disabled={disabled}
					key={word}
					onToggle={onToggle}
					selected={selected.includes(word)}
					shaking={shaking && selected.includes(word)}
					word={word}
				/>
			))}
		</section>
	);
}
