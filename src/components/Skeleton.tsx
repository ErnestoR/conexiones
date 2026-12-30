/** Stands in for a board until the browser has said what day it is: every page is built without knowing. */
export function Skeleton() {
	return (
		<div
			aria-busy="true"
			aria-label="Cargando"
			className="flex flex-col gap-4"
			role="status"
		>
			<div className="mx-auto h-6 w-48 animate-pulse rounded bg-stone-200 dark:bg-stone-700" />
			<div className="grid grid-cols-4 gap-2">
				{Array.from({ length: 16 }, (_, i) => (
					<div
						className="h-16 animate-pulse rounded-lg bg-stone-200 sm:h-20 dark:bg-stone-700"
						// biome-ignore lint/suspicious/noArrayIndexKey: placeholder tiles never reorder
						key={i}
					/>
				))}
			</div>
		</div>
	);
}

/** In the place of a calendar and what is under it. */
export function SkeletonBlock() {
	return (
		<div
			aria-busy="true"
			aria-label="Cargando"
			className="h-96 animate-pulse rounded-lg bg-stone-200 dark:bg-stone-700"
			role="status"
		/>
	);
}
