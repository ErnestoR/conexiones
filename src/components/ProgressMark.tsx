import type { Progress } from "~/game/progress";

/** What a day's puzzle can show: how far the player is, or that it has not opened yet. */
export type Result = Progress | "locked";

export const RESULT_NAMES: Record<Result, string> = {
	won: "Resuelto",
	lost: "Fallido",
	playing: "En curso",
	none: "Sin jugar",
	locked: "Bloqueado",
};

/** The same results in the kids section. */
export const KIDS_RESULT_NAMES: Record<Result, string> = {
	won: "Resuelto",
	lost: "No salió",
	playing: "Sin terminar",
	none: "Sin jugar",
	locked: "Cerrado",
};

/** In the place of a result that is not known, because its puzzle has not arrived. */
export const UNKNOWN_RESULT = "Por cargar";

/** Each result has a shape of its own, so none is told by color alone. */
export const RESULT_CLASSES: Record<Result, string> = {
	won: "text-emerald-700 dark:text-emerald-400",
	lost: "text-red-600 dark:text-red-400",
	playing: "text-[#a37500] dark:text-yellow-400",
	none: "text-stone-500 dark:text-stone-400",
	locked: "text-stone-500 dark:text-stone-400",
};

const SHAPES: Record<Result, React.ReactNode> = {
	won: (
		<>
			<circle cx="8" cy="8" fill="currentColor" r="7.5" />
			<path
				className="stroke-stone-50 dark:stroke-stone-900"
				d="M4.5 8.3 7 10.8l4.6-5.2"
				strokeWidth="2"
			/>
		</>
	),
	lost: (
		<>
			<circle cx="8" cy="8" fill="currentColor" r="7.5" />
			<path
				className="stroke-stone-50 dark:stroke-stone-900"
				d="m5.2 5.2 5.6 5.6m0-5.6-5.6 5.6"
				strokeWidth="2"
			/>
		</>
	),
	playing: (
		<>
			<circle cx="8" cy="8" r="6.5" strokeWidth="1.75" />
			<path d="M8 1.5a6.5 6.5 0 0 1 0 13Z" fill="currentColor" stroke="none" />
		</>
	),
	none: <circle cx="8" cy="8" r="6.5" strokeWidth="1.5" />,
	locked: (
		<>
			<rect
				fill="currentColor"
				height="7.5"
				rx="1.5"
				stroke="none"
				width="11"
				x="2.5"
				y="7"
			/>
			<path d="M5 7V4.8a3 3 0 0 1 6 0V7" strokeWidth="1.75" />
		</>
	),
};

/** A puzzle's result as a small drawing, or the room for it while it is not known. Decorative: what is around it says the result in words. */
export function ProgressMark({
	result,
	className = "size-3.5",
}: {
	result: Result | undefined;
	className?: string;
}) {
	if (!result) return <span className={`shrink-0 ${className}`} />;
	return (
		<svg
			aria-hidden="true"
			className={`shrink-0 ${RESULT_CLASSES[result]} ${className}`}
			data-result={result}
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			viewBox="0 0 16 16"
		>
			{SHAPES[result]}
		</svg>
	);
}
