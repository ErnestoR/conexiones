interface TileProps {
	word: string;
	selected: boolean;
	shaking: boolean;
	disabled: boolean;
	onToggle: (word: string) => void;
}

function sizeClass(word: string): string {
	if (word.length >= 13) return "text-[9px] tracking-tight";
	if (word.length >= 10) return "text-[11px] tracking-tight";
	if (word.length >= 8) return "text-xs";
	return "text-sm";
}

export function Tile({
	word,
	selected,
	shaking,
	disabled,
	onToggle,
}: TileProps) {
	return (
		<button
			aria-pressed={selected}
			className={[
				"flex h-16 select-none items-center justify-center rounded-lg px-1 font-bold uppercase leading-tight transition-transform duration-150 active:scale-95 sm:h-20 sm:text-base",
				sizeClass(word),
				selected
					? "bg-stone-700 text-stone-50 dark:bg-stone-200 dark:text-stone-900"
					: "bg-stone-200 text-stone-900 hover:bg-stone-300 dark:bg-stone-700 dark:text-stone-50 dark:hover:bg-stone-600",
				shaking ? "animate-shake" : "",
			].join(" ")}
			disabled={disabled}
			onClick={() => onToggle(word)}
			type="button"
		>
			<span className="text-center break-words">{word}</span>
		</button>
	);
}
