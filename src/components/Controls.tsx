interface ControlsProps {
	canSubmit: boolean;
	canDeselect: boolean;
	disabled: boolean;
	onShuffle: () => void;
	onDeselect: () => void;
	onSubmit: () => void;
}

const base =
	"rounded-full border px-4 py-2.5 font-semibold text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40";
const secondary = `${base} border-stone-900 bg-transparent hover:bg-stone-200 dark:border-stone-100 dark:hover:bg-stone-800`;
const primary = `${base} border-stone-900 bg-stone-900 text-stone-50 hover:bg-stone-700 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300 disabled:bg-transparent disabled:text-inherit dark:disabled:bg-transparent`;

export function Controls({
	canSubmit,
	canDeselect,
	disabled,
	onShuffle,
	onDeselect,
	onSubmit,
}: ControlsProps) {
	return (
		<div className="flex flex-wrap justify-center gap-2">
			<button
				className={secondary}
				disabled={disabled}
				onClick={onShuffle}
				type="button"
			>
				Mezclar
			</button>
			<button
				className={secondary}
				disabled={disabled || !canDeselect}
				onClick={onDeselect}
				type="button"
			>
				Deseleccionar todo
			</button>
			<button
				className={primary}
				disabled={disabled || !canSubmit}
				onClick={onSubmit}
				type="button"
			>
				Enviar
			</button>
		</div>
	);
}
