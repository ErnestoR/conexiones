import { MAX_MISTAKES } from "~/game/engine";

/**
 * Four dots; a spent one pops and vanishes. The transition only plays on a
 * change, so a restored game must mount this fresh (see `key` in Game). A
 * screen reader hears the count with the result of the guess (`guessHeard`).
 */
export function Mistakes({ left }: { left: number }) {
	return (
		<div className="flex items-center justify-center gap-2 text-sm">
			<span>Errores restantes:</span>
			<span
				aria-label={`${left} de ${MAX_MISTAKES}`}
				className="flex gap-1.5"
				role="img"
			>
				{Array.from({ length: MAX_MISTAKES }, (_, i) => (
					<span
						className={`size-3.5 rounded-full bg-stone-700 transition-[scale,opacity] duration-300 ease-[cubic-bezier(0.3,-0.9,0.6,1)] forced-color-adjust-none motion-reduce:transition-none dark:bg-stone-200 ${
							i < left ? "" : "scale-0 opacity-0"
						}`}
						// biome-ignore lint/suspicious/noArrayIndexKey: dots are positional and never reorder
						key={i}
					/>
				))}
			</span>
		</div>
	);
}
