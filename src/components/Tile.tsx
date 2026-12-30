import { type CSSProperties, useEffect, useRef } from "react";
import { MOTION } from "./motion";
import { TipIcon } from "./TipIcon";
import { PAIR_TIP_ID } from "./TipList";
import { useReducedMotion } from "./useReducedMotion";
import { measureEntry } from "./wordWidth";

interface TileProps {
	word: string;
	/** Spanish name of the glyph on a pictogram tile, its accessible name; null on a text tile, which is named by its word. */
	label: string | null;
	selected: boolean;
	/** One of the two tiles a tip marks. */
	hinted: boolean;
	shaking: boolean;
	/** Delay of this tile's bounce after `Enviar`, or null when it is not bouncing. */
	bounceDelay: number | null;
	disabled: boolean;
	onToggle: (word: string) => void;
}

/** Look of a tile; shared with the ghosts that fade into a solved bar. */
export function tileClasses(selected: boolean, pictogram: boolean): string {
	return [
		"flex h-16 select-none items-center justify-center rounded-lg px-1 font-bold leading-tight sm:h-20",
		pictogram ? "" : "@container uppercase",
		selected
			? "forced-color-adjust-none bg-stone-700 text-stone-50 dark:bg-stone-200 dark:text-stone-900"
			: "bg-stone-200 text-stone-900 dark:bg-stone-700 dark:text-stone-50",
	].join(" ");
}

/**
 * What a tile shows: its glyph drawn large in the pictogram font, in the tile's
 * text color, or its word at the usual size, or at the largest one that fits the
 * tile (`100cqw`, its width inside the padding) when the word is too long for it.
 * The lines of several words are balanced, which keeps the first one clear of the
 * bulb on the tile's corner.
 */
export function TileFace({
	word,
	pictogram,
}: {
	word: string;
	pictogram: boolean;
}) {
	if (pictogram)
		return (
			<span className="font-emoji font-synthesis-none text-[2.25rem] leading-none sm:text-[2.75rem]">
				{word}
			</span>
		);
	const { ems, tight } = measureEntry(word);
	return (
		<span
			className={`text-center text-balance text-[length:min(0.875rem,100cqw/var(--ems))] sm:text-[length:min(1rem,100cqw/var(--ems))] ${tight ? "tracking-tight" : ""}`}
			style={{ "--ems": ems } as CSSProperties}
		>
			{word}
		</span>
	);
}

/** The bulb's disc on a marked tile; its ring, in the page's color, sets it off from any tile. */
export const TIP_DISC_CLASS =
	"bg-stone-900 text-stone-50 ring-stone-50 dark:bg-stone-100 dark:text-stone-900 dark:ring-stone-900";

/** Marks a tile of the pair: a dashed line inside its edge, in the text color, and a bulb on its corner. Selecting the tile keeps both. */
function TipMark() {
	return (
		<span
			aria-hidden="true"
			className="pointer-events-none absolute inset-0 rounded-lg border-2 border-dashed border-current"
			data-tip-mark
		>
			<span
				className={`absolute -top-2.5 -right-2 flex size-4.5 items-center justify-center rounded-full ring-2 ${TIP_DISC_CLASS}`}
			>
				<TipIcon className="size-3" />
			</span>
		</span>
	);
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
	label,
	selected,
	hinted,
	shaking,
	bounceDelay,
	disabled,
	onToggle,
}: TileProps) {
	const ref = useRef<HTMLButtonElement>(null);
	const reduced = useReducedMotion();
	const wasSelected = useRef(selected);
	const pictogram = label !== null;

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
			aria-describedby={hinted ? PAIR_TIP_ID : undefined}
			// Not `disabled`, which would drop the focus while a guess plays out.
			aria-disabled={disabled || undefined}
			aria-label={label ?? undefined}
			aria-pressed={selected}
			className={`${tileClasses(selected, pictogram)} relative transition-transform duration-150 focus-visible:z-20 motion-reduce:transition-none ${
				disabled ? "" : "active:scale-95 motion-reduce:active:scale-100"
			} ${selected ? "" : "hover:bg-stone-300 dark:hover:bg-stone-600"} ${
				hinted ? "z-10" : ""
			}`}
			data-word={word}
			onClick={(event) => {
				// Safari does not focus a button that is clicked, and the arrows go on from there.
				event.currentTarget.focus({ preventScroll: true });
				if (!disabled) onToggle(word);
			}}
			ref={ref}
			type="button"
		>
			<TileFace pictogram={pictogram} word={word} />
			{hinted ? <TipMark /> : null}
		</button>
	);
}
