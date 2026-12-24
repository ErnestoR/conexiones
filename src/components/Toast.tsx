export function Toast({ message }: { message: string | null }) {
	return (
		<div
			aria-live="assertive"
			className="pointer-events-none fixed inset-x-0 top-[calc(5rem+env(safe-area-inset-top))] z-[70] flex justify-center px-4"
		>
			{message ? (
				<p className="animate-pop rounded-md bg-stone-900 px-4 py-2 text-sm font-semibold text-stone-50 shadow-lg motion-reduce:animate-none dark:bg-stone-100 dark:text-stone-900">
					{message}
				</p>
			) : null}
		</div>
	);
}
