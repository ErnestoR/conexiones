/** Over the page, under the top bar. */
const ON_THE_PAGE = "fixed top-[calc(5rem+env(safe-area-inset-top))]";

export function Toast({
	message,
	place = ON_THE_PAGE,
}: {
	message: string | null;
	place?: string;
}) {
	return (
		<div
			aria-live="assertive"
			className={`pointer-events-none inset-x-0 z-[70] flex justify-center px-4 ${place}`}
		>
			{message ? (
				<p className="animate-pop rounded-md bg-stone-900 px-4 py-2 text-sm font-semibold text-stone-50 shadow-lg motion-reduce:animate-none dark:bg-stone-100 dark:text-stone-900">
					{message}
				</p>
			) : null}
		</div>
	);
}
