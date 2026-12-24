interface SoundSwitchProps {
	on: boolean;
	onToggle: () => void;
	className: string;
}

const NAME = "Sonido al ganar";

/** Turns the win sound on and off: a speaker with sound waves, or crossed out. */
export function SoundSwitch({ on, onToggle, className }: SoundSwitchProps) {
	return (
		<button
			aria-checked={on}
			aria-label={NAME}
			className={`flex size-11.5 shrink-0 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-200 dark:text-stone-400 dark:hover:bg-stone-800 ${className}`}
			onClick={onToggle}
			role="switch"
			title={NAME}
			type="button"
		>
			<svg
				aria-hidden="true"
				className="size-5"
				fill="none"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={2}
				viewBox="0 0 24 24"
			>
				<path d="M11 5 6.5 9H3v6h3.5L11 19Z" fill="currentColor" />
				<path
					d={
						on
							? "M15 9.2a4 4 0 0 1 0 5.6M17.8 6.2a8.2 8.2 0 0 1 0 11.6"
							: "m15.5 9.5 5 5m0-5-5 5"
					}
				/>
			</svg>
		</button>
	);
}
