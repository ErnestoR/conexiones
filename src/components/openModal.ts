/**
 * Opens a dialog over the page, which stops scrolling meanwhile. Where the
 * scrollbar takes up room, `styles.css` keeps that room free, or the page behind
 * would move sideways.
 */
export function openModal(dialog: HTMLDialogElement | null): void {
	const { clientWidth, style } = document.documentElement;
	style.setProperty("--scrollbar", `${window.innerWidth - clientWidth}px`);
	dialog?.showModal();
}
