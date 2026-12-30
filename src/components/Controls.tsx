import { pressable } from "./pressable";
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

/** One that cannot be pressed is at 40%: its colors, not its opacity, which would fade the ring around it too. */
const base =
	"rounded-full border px-4 py-2.5 font-semibold text-sm transition-[color,background-color,scale] aria-disabled:cursor-not-allowed aria-disabled:border-stone-900/40 aria-disabled:text-stone-900/40 dark:aria-disabled:border-stone-100/40 dark:aria-disabled:text-stone-100/40";
/** An outlined button; its text and icon take the page's text color, as strong as the border. */
export const SECONDARY_CLASS = `${base} border-stone-900 bg-transparent hover:bg-stone-200 dark:border-stone-100 dark:hover:bg-stone-800 aria-disabled:hover:bg-stone-200/40 dark:aria-disabled:hover:bg-stone-800/40`;
/** The filled button, for what comes next. */
export const PRIMARY_CLASS = `${base} border-stone-900 bg-stone-900 text-stone-50 hover:bg-stone-700 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300 aria-disabled:bg-transparent dark:aria-disabled:bg-transparent`;

/** A round button with only an icon. The focus ring is inside its circle: on a phone there is no room around it. */
export const ROUND_CLASS =
	"flex size-11 shrink-0 items-center justify-center rounded-full text-stone-600 hover:bg-stone-200 focus-visible:shadow-none focus-visible:-outline-offset-4 dark:text-stone-400 dark:hover:bg-stone-800";

/** How the tutorial shows that it presses a button. */
const PRESSED_CLASS = "scale-90 outline-3 outline-offset-2 outline-amber-500";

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

/** The one that the tutorial presses looks as it did before. */
const press = ({ disabled, pressed, onPress }: ButtonProps) =>
	pressable(disabled && !pressed, onPress);

export function TipButton({
	left,
	disabled,
	...props
}: ButtonProps & { left: number }) {
	return (
		<button
			{...press({ ...props, disabled: disabled || left === 0 })}
			className={`${SECONDARY_CLASS} flex items-center gap-1.5 ${props.pressed ? PRESSED_CLASS : ""}`}
			type="button"
		>
			<TipIcon className="size-4" />
			<span aria-hidden="true" className="whitespace-nowrap tabular-nums">
				Pista · {left}
			</span>
			<span className="sr-only">{tipName(left)}</span>
		</button>
	);
}

export function ShuffleButton(props: ButtonProps) {
	return (
		<button
			{...press(props)}
			className={`${SECONDARY_CLASS} ${props.pressed ? PRESSED_CLASS : ""}`}
			type="button"
		>
			Mezclar
		</button>
	);
}

/** `Enviar`, filled once four tiles are selected. */
export function SubmitButton(props: ButtonProps) {
	return (
		<button
			{...press(props)}
			className={`${PRIMARY_CLASS} ${props.pressed ? PRESSED_CLASS : ""}`}
			type="button"
		>
			Enviar
		</button>
	);
}

/** With large letters a pair reaches into the page's margins, as far as the focus ring has room, and from there its buttons drop one under the other. */
const PAIR_CLASS =
	"flex max-w-[calc(100%+1.25rem)] shrink-0 flex-wrap justify-center gap-2";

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
			<div className={PAIR_CLASS}>
				<TipButton disabled={disabled} left={tipsLeft} onPress={onTip} />
				<ShuffleButton disabled={disabled} onPress={onShuffle} />
			</div>
			<div className={PAIR_CLASS}>
				<button
					{...pressable(disabled || !canDeselect, onDeselect)}
					className={SECONDARY_CLASS}
					type="button"
				>
					Deseleccionar todo
				</button>
				<SubmitButton disabled={disabled || !canSubmit} onPress={onSubmit} />
			</div>
		</div>
	);
}
