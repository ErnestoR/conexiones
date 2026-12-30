import { useLayoutEffect, useRef } from "react";
import { PRIMARY_CLASS, SECONDARY_CLASS } from "./Controls";
import { openModal } from "./openModal";
import { pressOnce } from "./pressable";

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
	useLayoutEffect(() => {
		if (dialog.current?.open) return;
		openModal(dialog.current);
		cancel.current?.focus({ preventScroll: true });
	}, []);
	return (
		<dialog
			aria-describedby="erase-what"
			aria-labelledby="erase-title"
			className="animate-pop m-auto max-h-[92dvh] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-2xl bg-stone-50 p-5 text-stone-900 shadow-xl backdrop:bg-black/50 motion-reduce:animate-none dark:bg-stone-900 dark:text-stone-100"
			onClose={onClose}
			onKeyDown={pressOnce}
			ref={dialog}
			role="alertdialog"
		>
			<h2 className="text-xl font-black text-balance" id="erase-title">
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
				<p>El sonido y la apariencia se quedan como están.</p>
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
					onClick={onErase}
					type="button"
				>
					Borrar progreso
				</button>
			</div>
		</dialog>
	);
}
