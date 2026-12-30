import type { ReactNode } from "react";

/** Midnight has passed with a day's board on the page: offers the new day, and takes nothing away. Always there, also without anything to say, because a screen reader only hears what changes in it. */
export function NewDayNotice({
	children,
	onPlay,
}: {
	children: ReactNode | null;
	onPlay: () => void;
}) {
	return (
		<div role="status">
			{children ? (
				<p className="mb-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm font-semibold">
					{children}
					<button
						className="min-h-10 rounded-full bg-stone-900 px-4 py-2 text-stone-50 hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
						onClick={onPlay}
						type="button"
					>
						Jugar
					</button>
				</p>
			) : null}
		</div>
	);
}
