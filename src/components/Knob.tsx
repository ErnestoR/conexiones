/** The look of a switch. The knob says whether it is on by its place, not only by its color. */
export function Knob({ on }: { on: boolean }) {
	return (
		<span
			aria-hidden="true"
			className={`ml-auto flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-current px-0.5 ${on ? "justify-end bg-current" : ""}`}
		>
			<span
				className={`size-3 rounded-full ${on ? "bg-stone-50 dark:bg-stone-900" : "bg-current"}`}
			/>
		</span>
	);
}
