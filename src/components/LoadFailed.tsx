import { type ReactNode, useEffect, useRef } from "react";
import { pressable } from "./pressable";
import { focusHeading } from "./useHeadingFocus";
import type { MonthWait } from "./useMonth";
import type { Results } from "./useResults";

/** In the place of what a month's file has, when it did not arrive. Its text is an alert, so it is read out when it appears and each time that `Reintentar` fails. */
export function LoadFailed({
	children,
	month,
}: {
	/** What is missing, as the title. */
	children: ReactNode;
	month: MonthWait;
}) {
	return (
		<div className="flex flex-col items-center gap-5 rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700">
			<div className="space-y-3" role="alert">
				{children}
				<p className="text-balance" key={month.failures}>
					{month.failures > 1 ? "Todavía no se puede. " : null}Revisa tu
					conexión a internet e inténtalo de nuevo. Lo que ya jugaste sigue
					guardado.
				</p>
			</div>
			<Retry month={month} />
		</div>
	);
}

function Retry({ month: { coming, retry } }: { month: MonthWait }) {
	return (
		<button
			{...pressable(coming, retry)}
			className="min-h-11 rounded-full bg-stone-900 px-6 font-semibold text-stone-50 hover:bg-stone-700 aria-disabled:cursor-progress dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
			type="button"
		>
			{coming ? "Cargando…" : "Reintentar"}
		</button>
	);
}

/**
 * For the end of a page whose results are not known. It moves nothing that is
 * above, and stays in sight over it (`styles.css`): the month can still be
 * changed, and its puzzles opened.
 */
export function ResultsFailed({ results: { missing } }: { results: Results }) {
	const failed = missing !== null && missing.failures > 0;
	const before = useRef(false);
	useEffect(() => {
		// `Reintentar` goes away with the message, and may have had the focus: with the keyboard back to the list, where the player was, or else to the heading, from where the arrows scroll the page. What they were looking at stays in sight.
		if (before.current && !failed) {
			if (
				document.activeElement === document.body &&
				document.documentElement.hasAttribute("data-by-key")
			)
				document
					.querySelector<HTMLElement>('main ol a[tabindex="0"]')
					?.focus({ preventScroll: true });
			focusHeading({ preventScroll: true });
		}
		before.current = failed;
	}, [failed]);
	if (!failed) return null;
	return (
		<div
			className="page-slides:[view-transition-name:failed] bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-10 mt-4 flex flex-wrap items-center justify-end gap-x-3 gap-y-2 rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm shadow-lg dark:border-stone-700 dark:bg-stone-900"
			data-over-the-page
		>
			<div className="grow basis-44" role="alert">
				<p className="font-bold">
					No pudimos cargar los resultados de este mes
				</p>
				<p key={missing.failures}>
					{missing.failures > 1 ? "Todavía no se puede. " : null}Lo que ya
					jugaste sigue guardado.
				</p>
			</div>
			<Retry month={missing} />
		</div>
	);
}
