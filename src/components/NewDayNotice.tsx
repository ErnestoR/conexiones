import type { ReactNode } from "react";

/** Midnight has passed with a day's board on the page: offers the new day, and takes nothing away. */
export function NewDayNotice({
	children,
	onPlay,
}: {
	children: ReactNode;
	onPlay: () => void;
}) {
	return (
		<p
			className="mb-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm font-semibold"
			role="status"
		>
			{children}
			<button
				className="rounded-full bg-stone-900 px-4 py-2 text-stone-50 hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
				onClick={onPlay}
				type="button"
			>
				Jugar
			</button>
		</p>
	);
}
