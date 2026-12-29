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
	"rounded-full border px-4 py-2.5 font-semibold text-sm transition-[color,background-color,scale] disabled:cursor-not-allowed disabled:opacity-40";
/** An outlined button; its text and icon take the page's text color, as strong as the border. */
export const SECONDARY_CLASS = `${base} border-stone-900 bg-transparent hover:bg-stone-200 dark:border-stone-100 dark:hover:bg-stone-800`;
/** The filled button, for what comes next. */
export const PRIMARY_CLASS = `${base} border-stone-900 bg-stone-900 text-stone-50 hover:bg-stone-700 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300 disabled:bg-transparent disabled:text-inherit dark:disabled:bg-transparent`;

/** How the tutorial shows that it presses a button. */
const PRESSED_CLASS =
	"scale-90 outline-3 outline-offset-2 outline-amber-500 disabled:opacity-100";

interface ButtonProps {
	disabled: boolean;
	/** The tutorial is pressing it. */
	pressed?: boolean;
	onPress?: () => void;
}

function tipName(left: number): string {
	if (left === 0) return "Pista, no quedan";
	return left === 1 ? "Pista, queda 1" : `Pista, quedan ${left}`;
}

export function TipButton({
	left,
	disabled,
	pressed,
	onPress,
}: ButtonProps & { left: number }) {
	return (
		<button
			aria-label={tipName(left)}
			className={`${SECONDARY_CLASS} flex items-center gap-1.5 ${pressed ? PRESSED_CLASS : ""}`}
			disabled={disabled || left === 0}
			onClick={onPress}
			type="button"
		>
			<TipIcon className="size-4" />
			<span className="whitespace-nowrap tabular-nums">Pista · {left}</span>
		</button>
	);
}

export function ShuffleButton({ disabled, pressed, onPress }: ButtonProps) {
	return (
		<button
			className={`${SECONDARY_CLASS} ${pressed ? PRESSED_CLASS : ""}`}
			disabled={disabled}
			onClick={onPress}
			type="button"
		>
			Mezclar
		</button>
	);
}

/** `Enviar`, filled once four tiles are selected. */
export function SubmitButton({ disabled, pressed, onPress }: ButtonProps) {
	return (
		<button
			className={`${PRIMARY_CLASS} ${pressed ? PRESSED_CLASS : ""}`}
			disabled={disabled}
			onClick={onPress}
			type="button"
		>
			Enviar
		</button>
	);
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
				<TipButton disabled={disabled} left={tipsLeft} onPress={onTip} />
				<ShuffleButton disabled={disabled} onPress={onShuffle} />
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
				<SubmitButton disabled={disabled || !canSubmit} onPress={onSubmit} />
			</div>
		</div>
	);
}
