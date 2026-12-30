import { ROUND_CLASS } from "./Controls";
import { toggleSound, useSoundOn } from "./sound";

export const SOUND_NAME = "Sonido al ganar";

/** A speaker with sound waves, or crossed out. */
export function SoundIcon({ on }: { on: boolean }) {
	return (
		<svg
			aria-hidden="true"
			className="size-5.5 shrink-0"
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
						: "m15 9 6 6m0-6-6 6"
				}
			/>
		</svg>
	);
}

/** Turns the win sound on and off from the end screen, which covers the menu. */
export function SoundSwitch({ className }: { className: string }) {
	const on = useSoundOn();
	return (
		<button
			aria-checked={on}
			aria-label={SOUND_NAME}
			className={`${ROUND_CLASS} ${className}`}
			onClick={toggleSound}
			role="switch"
			title={SOUND_NAME}
			type="button"
		>
			<SoundIcon on={on} />
		</button>
	);
}
