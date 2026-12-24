import { TipIcon } from "./TipIcon";

interface ControlsProps {
	canSubmit: boolean;
	canDeselect: boolean;
	tipsLeft: number;
	disabled: boolean;
	onTip: () => void;
	onShuffle: () => void;
	onDeselect: () => void;
	onSubmit: () => void;
}

const base =
	"rounded-full border px-4 py-2.5 font-semibold text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40";
/** An outlined button; its text and icon take the page's text color, as strong as the border. */
export const SECONDARY_CLASS = `${base} border-stone-900 bg-transparent hover:bg-stone-200 dark:border-stone-100 dark:hover:bg-stone-800`;
const primary = `${base} border-stone-900 bg-stone-900 text-stone-50 hover:bg-stone-700 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300 disabled:bg-transparent disabled:text-inherit dark:disabled:bg-transparent`;

function tipName(left: number): string {
	if (left === 0) return "Pista, no quedan";
	return left === 1 ? "Pista, queda 1" : `Pista, quedan ${left}`;
}

/** Two pairs that wrap whole: on a phone, `Pista` sits a row away from `Enviar`, so neither is tapped for the other. */
export function Controls({
	canSubmit,
	canDeselect,
	tipsLeft,
	disabled,
	onTip,
	onShuffle,
	onDeselect,
	onSubmit,
}: ControlsProps) {
	return (
		<div className="flex flex-wrap justify-center gap-2">
			<div className="flex gap-2">
				<button
					aria-label={tipName(tipsLeft)}
					className={`${SECONDARY_CLASS} flex items-center gap-1.5`}
					disabled={disabled || tipsLeft === 0}
					onClick={onTip}
					type="button"
				>
					<TipIcon className="size-4" />
					<span className="tabular-nums">Pista · {tipsLeft}</span>
				</button>
				<button
					className={SECONDARY_CLASS}
					disabled={disabled}
					onClick={onShuffle}
					type="button"
				>
					Mezclar
				</button>
			</div>
			<div className="flex gap-2">
				<button
					className={`${SECONDARY_CLASS} whitespace-nowrap`}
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
		</div>
	);
}
