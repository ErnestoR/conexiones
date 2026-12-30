import { useEffect, useLayoutEffect, useRef } from "react";
import { hasProgress } from "~/game/storage";
import { PRIMARY_CLASS, SECONDARY_CLASS } from "./Controls";
import { openModal } from "./openModal";
import { setTrouble, useTrouble, watchErrors } from "./trouble";
import { focusHeading } from "./useHeadingFocus";

/** Says over the page that something went wrong on it, when the page itself is still there. */
export function TroubleNotice() {
	useEffect(watchErrors, []);
	return useTrouble() ? <Notice /> : null;
}

function Notice() {
	const dialog = useRef<HTMLDialogElement>(null);
	const goOn = useRef<HTMLButtonElement>(null);
	useLayoutEffect(() => {
		try {
			openModal(dialog.current);
		} catch {
			// What broke may be the browser's dialogs. Then it is a box on the page.
			dialog.current?.setAttribute("open", "");
		}
		goOn.current?.focus({ preventScroll: true });
	}, []);
	const close = () => {
		setTrouble(false);
		// The browser gives the focus back, if what had it is still there.
		setTimeout(focusHeading);
	};
	return (
		<dialog
			aria-describedby="trouble-what"
			aria-labelledby="trouble-title"
			className="page-changes:[view-transition-name:trouble] page-changes:[view-transition-class:dialog] page-changes:backdrop:[view-transition-name:trouble-shade] page-changes:backdrop:[view-transition-class:dialog] animate-pop fixed inset-0 z-50 m-auto max-h-[92dvh] w-[min(24rem,100vw-min(2.375rem,12vw))] max-w-none overflow-y-auto overscroll-contain rounded-2xl bg-stone-50 p-[min(--spacing(5),6.25vw)] text-stone-900 shadow-xl backdrop:bg-black/50 motion-reduce:animate-none dark:bg-stone-900 dark:text-stone-100"
			onClose={close}
			ref={dialog}
			role="alertdialog"
		>
			<h2 className="text-xl font-black text-balance" id="trouble-title">
				Algo salió mal
			</h2>
			<p className="mt-2 text-sm" id="trouble-what">
				Puedes seguir jugando. Si algo no responde, vuelve a cargar la página.
				{hasProgress() ? " Lo que ya jugaste sigue guardado." : null}
			</p>
			<div className="mt-5 flex flex-wrap gap-2">
				<button
					className={`${PRIMARY_CLASS} flex-auto`}
					onClick={() => dialog.current?.close()}
					ref={goOn}
					type="button"
				>
					Seguir
				</button>
				<button
					className={`${SECONDARY_CLASS} flex-auto`}
					onClick={() => location.reload()}
					type="button"
				>
					Volver a cargar
				</button>
			</div>
		</dialog>
	);
}
