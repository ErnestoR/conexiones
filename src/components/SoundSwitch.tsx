import { toggleSound, useSoundOn } from "./sound";

const NAME = "Sonido al ganar";
/** The speaker, on the page and under the pointer. */
export const SOUND_CLASS =
	"text-stone-600 hover:bg-stone-200 dark:text-stone-400 dark:hover:bg-stone-800";

/** Turns the win sound on and off: a speaker with sound waves, or crossed out. Neither until the setting is known, so it never shows the wrong one. */
export function SoundSwitch({ className }: { className: string }) {
	const on = useSoundOn();
	return (
		// The focus ring is inside its circle: on a phone there is no room around it.
		<button
			aria-checked={on ?? true}
			aria-label={NAME}
			className={`flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:shadow-none focus-visible:-outline-offset-4 ${SOUND_CLASS} ${className}`}
			onClick={toggleSound}
			role="switch"
			title={NAME}
			type="button"
		>
			<svg
				aria-hidden="true"
				className="size-5.5"
				fill="none"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={2}
				viewBox="0 0 24 24"
			>
				<path d="M11 5 6.5 9H3v6h3.5L11 19Z" fill="currentColor" />
				{on === null ? null : (
					<path
						d={
							on
								? "M15 9.2a4 4 0 0 1 0 5.6M17.8 6.2a8.2 8.2 0 0 1 0 11.6"
								: "m15 9 6 6m0-6-6 6"
						}
					/>
				)}
			</svg>
		</button>
	);
}
