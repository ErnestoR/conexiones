import { useLayoutEffect, useRef } from "react";
import { PRIMARY_CLASS, SECONDARY_CLASS } from "./Controls";
import { TIP_GUARD_MS } from "./motion";
import { openModal } from "./openModal";
import { pressOnce } from "./pressable";

/** How many parts `TIP_GUARD_MS` is counted in. */
const TICKS = 6;

/** Asks before it deletes what cannot be brought back. It opens on the button that deletes nothing. */
export function EraseProgress({
	onErase,
	onClose,
}: {
	onErase: () => void;
	/** `Cancelar`, `Escape` or, on Android, the back button. Takes the dialog off the page. */
	onClose: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const cancel = useRef<HTMLButtonElement>(null);
	/** Whether the button that erases works yet. */
	const armed = useRef(false);
	useLayoutEffect(() => {
		if (!dialog.current?.open) openModal(dialog.current);
		// The title has the focus first. Safari scrolls to it from a timer, but to whatever has the focus by then: with large letters the button is far below. So this one comes after.
		const timer = setTimeout(() =>
			cancel.current?.focus({ preventScroll: true }),
		);
		// Counted in ticks, not by a clock: a tap that waits while the page is frozen is handled before the ticks go on. Its own time says nothing, because Safari gives it the one at which it is handled.
		let ticks = 0;
		const guard = setInterval(() => {
			ticks += 1;
			if (ticks < TICKS) return;
			armed.current = true;
			clearInterval(guard);
		}, TIP_GUARD_MS / TICKS);
		return () => {
			clearTimeout(timer);
			clearInterval(guard);
		};
	}, []);
	return (
		<dialog
			aria-describedby="erase-what"
			aria-labelledby="erase-title"
			className="animate-pop m-auto max-h-[92dvh] w-[min(24rem,100vw-min(2.375rem,12vw))] max-w-none overflow-y-auto overscroll-contain rounded-2xl bg-stone-50 p-[min(--spacing(5),6.25vw)] text-stone-900 shadow-xl backdrop:bg-black/50 motion-reduce:animate-none dark:bg-stone-900 dark:text-stone-100"
			onClose={onClose}
			onKeyDown={pressOnce}
			ref={dialog}
			role="alertdialog"
		>
			<h2
				className="text-xl font-black text-balance"
				id="erase-title"
				tabIndex={-1}
			>
				¿Borrar tu progreso?
			</h2>
			<div className="mt-2 space-y-2 text-sm" id="erase-what">
				<p>Se borra todo lo que se ha jugado en este dispositivo:</p>
				<ul className="list-disc space-y-1 pl-5">
					<li>Las partidas, terminadas o a medias, y las pistas usadas</li>
					<li>Los resultados del calendario y del archivo</li>
					<li>Las estadísticas y la racha</li>
					<li>Todo lo de la sección para niños</li>
				</ul>
				<p>
					El sonido, la apariencia y lo que elegiste en «Privacidad» se quedan
					como están.
				</p>
				<p className="font-bold">No se puede deshacer.</p>
			</div>
			<div className="mt-5 flex flex-wrap gap-2">
				<button
					className={`${PRIMARY_CLASS} flex-auto`}
					onClick={onClose}
					ref={cancel}
					type="button"
				>
					Cancelar
				</button>
				<button
					className={`${SECONDARY_CLASS} flex-auto border-red-700! text-red-700 dark:border-red-300! dark:text-red-300`}
					// On a phone held sideways it is where the menu's item was, so a double tap on that one lands here.
					onClick={() => {
						if (armed.current) onErase();
					}}
					type="button"
				>
					Borrar progreso
				</button>
			</div>
		</dialog>
	);
}
