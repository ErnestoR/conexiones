import { useEffect, useRef } from "react";
import { MOTION } from "./motion";
import { useReducedMotion } from "./useReducedMotion";

interface TileProps {
	word: string;
	selected: boolean;
	shaking: boolean;
	/** Delay of this tile's bounce after `Enviar`, or null when it is not bouncing. */
	bounceDelay: number | null;
	disabled: boolean;
	onToggle: (word: string) => void;
}

function sizeClass(word: string): string {
	if (word.length >= 13) return "text-[9px] tracking-tight";
	if (word.length >= 10) return "text-[11px] tracking-tight";
	if (word.length >= 8) return "text-xs";
	return "text-sm";
}

/** Look of a tile; shared with the ghosts that fade into a solved bar. */
export function tileClasses(word: string, selected: boolean): string {
	return [
		"flex h-16 select-none items-center justify-center rounded-lg px-1 font-bold uppercase leading-tight sm:h-20 sm:text-base",
		sizeClass(word),
		selected
			? "bg-stone-700 text-stone-50 dark:bg-stone-200 dark:text-stone-900"
			: "bg-stone-200 text-stone-900 dark:bg-stone-700 dark:text-stone-50",
	].join(" ");
}

const SELECT_POP: Keyframe[] = [
	{ transform: "scale(1)" },
	{ transform: "scale(1.06)", offset: 0.4 },
	{ transform: "scale(1)" },
];
const SHAKE: Keyframe[] = [
	{ transform: "translateX(0)" },
	{ transform: "translateX(-6px)", offset: 0.2 },
	{ transform: "translateX(6px)", offset: 0.4 },
	{ transform: "translateX(-6px)", offset: 0.6 },
	{ transform: "translateX(6px)", offset: 0.8 },
	{ transform: "translateX(0)" },
];
const BOUNCE: Keyframe[] = [
	{ transform: "translateY(0)" },
	{ transform: "translateY(-10px)", offset: 0.45 },
	{ transform: "translateY(0)" },
];

export function Tile({
	word,
	selected,
	shaking,
	bounceDelay,
	disabled,
	onToggle,
}: TileProps) {
	const ref = useRef<HTMLButtonElement>(null);
	const reduced = useReducedMotion();
	const wasSelected = useRef(selected);

	// A small pop when the tile becomes selected, not when it mounts selected.
	useEffect(() => {
		const became = selected && !wasSelected.current;
		wasSelected.current = selected;
		if (!became || reduced) return;
		ref.current?.animate(SELECT_POP, { duration: 220, easing: "ease-out" });
	}, [selected, reduced]);

	useEffect(() => {
		if (!shaking || reduced) return;
		ref.current?.animate(SHAKE, {
			duration: MOTION.shake,
			easing: "ease-in-out",
		});
	}, [shaking, reduced]);

	useEffect(() => {
		if (bounceDelay === null || reduced) return;
		ref.current?.animate(BOUNCE, {
			duration: MOTION.bounce,
			delay: bounceDelay,
			easing: "ease-out",
		});
	}, [bounceDelay, reduced]);

	return (
		<button
			aria-pressed={selected}
			className={`${tileClasses(word, selected)} transition-transform duration-150 active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 ${
				selected ? "" : "hover:bg-stone-300 dark:hover:bg-stone-600"
			}`}
			data-word={word}
			disabled={disabled}
			onClick={() => onToggle(word)}
			ref={ref}
			type="button"
		>
			<span className="text-center break-words">{word}</span>
		</button>
	);
}
