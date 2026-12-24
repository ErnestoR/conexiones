import { useLayoutEffect, useRef } from "react";
import type { Group } from "~/data/schema";
import { EASE_OUT, FLIP_ID, MOTION } from "./motion";
import { SolvedGroup } from "./SolvedGroup";
import { Tile, TileFace, tileClasses } from "./Tile";
import { useReducedMotion } from "./useReducedMotion";

interface BoardProps {
	/** Bars above the tiles, in the order they were solved or revealed. */
	solved: readonly Group[];
	/** A bar growing in over the ghosts of its four tiles, placed after `solved`. */
	merging: { group: Group; words: readonly string[] } | null;
	/** Tiles in display order. */
	words: readonly string[];
	/** Glyph names of a pictogram puzzle, which turn every tile into a glyph; null on a text puzzle. */
	labels: Readonly<Record<string, string>> | null;
	selected: readonly string[];
	/** The two tiles a tip marks, if any. */
	hinted: readonly string[];
	shaking: readonly string[];
	/** Tiles bouncing after `Enviar`, in selection order; the index sets the delay. */
	bouncing: readonly string[];
	disabled: boolean;
	onToggle: (word: string) => void;
}

interface Point {
	x: number;
	y: number;
}

export function Board({
	solved,
	merging,
	words,
	labels,
	selected,
	hinted,
	shaking,
	bouncing,
	disabled,
	onToggle,
}: BoardProps) {
	const section = useRef<HTMLElement>(null);
	const positions = useRef(new Map<string, Point>());
	const reduced = useReducedMotion();
	const pictogram = labels !== null;
	// Under 390px a board of words takes more of the screen, so long words stay readable.
	const gap = pictogram ? "gap-2" : "gap-2 max-[390px]:gap-1";

	// FLIP: after every commit, compare each tile's layout slot with the one it
	// had and play the difference as a transform, so reorders (Mezclar, a group
	// gathering in the first row) slide instead of jumping. `offsetLeft/Top`
	// ignore transforms, so a running move never pollutes the measurement.
	useLayoutEffect(() => {
		const next = new Map<string, Point>();
		const tiles =
			section.current?.querySelectorAll<HTMLElement>("[data-word]") ?? [];
		for (const tile of tiles) {
			const word = tile.dataset.word as string;
			const now = { x: tile.offsetLeft, y: tile.offsetTop };
			next.set(word, now);
			const before = positions.current.get(word);
			if (!before || reduced || (before.x === now.x && before.y === now.y))
				continue;
			let dx = before.x - now.x;
			let dy = before.y - now.y;
			const running = tile
				.getAnimations()
				.filter((animation) => animation.id === FLIP_ID);
			if (running.length > 0) {
				// Start from where the player sees the tile, mid-move, not from its old slot.
				const matrix = new DOMMatrixReadOnly(getComputedStyle(tile).transform);
				dx += matrix.e;
				dy += matrix.f;
				for (const animation of running) animation.cancel();
			}
			tile.animate(
				[{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
				{ id: FLIP_ID, duration: MOTION.move, easing: EASE_OUT },
			);
		}
		positions.current = next;
	});

	return (
		<section
			aria-label="Tablero"
			className={`relative grid grid-cols-4 ${gap} ${pictogram ? "" : "max-[390px]:-mx-2"}`}
			ref={section}
		>
			{solved.map((group) => (
				<div className="col-span-4" key={group.category}>
					<SolvedGroup group={group} labels={labels} />
				</div>
			))}
			{merging ? (
				<div className="relative col-span-4" key={merging.group.category}>
					<SolvedGroup entering group={merging.group} labels={labels} />
					<div
						aria-hidden="true"
						className={`pointer-events-none absolute inset-0 grid grid-cols-4 ${gap}`}
					>
						{merging.words.map((word) => (
							<div
								className={`${tileClasses(true, pictogram)} animate-merge motion-reduce:hidden`}
								key={word}
							>
								<TileFace pictogram={pictogram} word={word} />
							</div>
						))}
					</div>
				</div>
			) : null}
			{words.map((word) => {
				const bounceIndex = bouncing.indexOf(word);
				return (
					<Tile
						bounceDelay={
							bounceIndex === -1 ? null : bounceIndex * MOTION.bounceStep
						}
						disabled={disabled}
						hinted={hinted.includes(word)}
						key={word}
						label={labels ? (labels[word] ?? word) : null}
						onToggle={onToggle}
						selected={selected.includes(word)}
						shaking={shaking.includes(word)}
						word={word}
					/>
				);
			})}
		</section>
	);
}
