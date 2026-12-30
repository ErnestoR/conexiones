import { type ReactNode, useEffect, useRef } from "react";
import { pressable } from "./pressable";
import { focusHeading } from "./useHeadingFocus";
import type { MonthWait } from "./useMonth";
import type { Results } from "./useResults";

/** In the place of what a month's file has, when it did not arrive. Its text is an alert, so it is read out when it appears and each time that `Reintentar` fails. */
export function LoadFailed({
	children,
	month: { failures, coming, retry },
}: {
	/** What is missing, as the title. */
	children: ReactNode;
	month: MonthWait;
}) {
	return (
		<div className="flex flex-col items-center gap-5 rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700">
			<div className="space-y-3" role="alert">
				{children}
				<p className="text-balance" key={failures}>
					{failures > 1 ? "Todavía no se puede. " : null}Revisa tu conexión a
					internet e inténtalo de nuevo. Lo que ya jugaste sigue guardado.
				</p>
			</div>
			<button
				{...pressable(coming, retry)}
				className="min-h-11 rounded-full bg-stone-900 px-6 font-semibold text-stone-50 hover:bg-stone-700 aria-disabled:cursor-progress dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
				type="button"
			>
				{coming ? "Cargando…" : "Reintentar"}
			</button>
		</div>
	);
}

/** Under a calendar whose results are not known. The month can still be changed, and its puzzles opened. */
export function ResultsFailed({ results: { missing } }: { results: Results }) {
	const failed = missing !== null && missing.failures > 0;
	const before = useRef(false);
	useEffect(() => {
		// `Reintentar` goes away with the message, and may have had the focus. The calendar is in sight already.
		if (before.current && !failed) focusHeading({ preventScroll: true });
		before.current = failed;
	}, [failed]);
	if (!failed) return null;
	return (
		<div className="mb-8">
			<LoadFailed month={missing}>
				<p className="font-bold text-balance">
					No pudimos cargar los resultados de este mes
				</p>
			</LoadFailed>
		</div>
	);
}
