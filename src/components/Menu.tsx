import { useLocation, useNavigate } from "@tanstack/react-router";
import {
	type KeyboardEvent,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { flushSync } from "react-dom";
import type { Appearance } from "~/game/storage";
import { appearance } from "./appearance";
import { isAlone } from "./arrowKeys";
import { ROUND_CLASS } from "./Controls";
import { EraseProgress } from "./EraseProgress";
import { Knob } from "./Knob";
import { LineIcon } from "./LineIcon";
import { setMenu, useMenu } from "./menuState";
import { TOAST_MS } from "./motion";
import { OverPage } from "./Part";
import { pressOnce } from "./pressable";
import { resetProgress } from "./reset";
import { SOUND_NAME, SoundIcon } from "./SoundSwitch";
import { toggleSound, useSoundOn } from "./sound";
import { Toast } from "./Toast";

const LOOKS: { is: Appearance; name: string; icon: string }[] = [
	{
		is: "light",
		name: "Claro",
		icon: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2.5V4M12 20v1.5M2.5 12H4M20 12h1.5M5.3 5.3l1 1M17.7 17.7l1 1M5.3 18.7l1-1M17.7 6.3l1-1",
	},
	{
		is: "dark",
		name: "Oscuro",
		icon: "M20 14.2A8.3 8.3 0 1 1 9.8 4a6.8 6.8 0 0 0 10.2 10.2Z",
	},
	{
		is: "system",
		name: "Sistema",
		icon: "M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5ZM12 16.5v3.5M8.5 20h7",
	},
];
const SHIELD =
	"M12 3 5 5.6v5.6c0 4.4 2.8 7.8 7 9.8 4.2-2 7-5.4 7-9.8V5.6L12 3ZM12 10v4.5";
const TRASH = "M4.5 7h15M9.5 7V4h5v3M6.5 7l.9 13h9.2l.9-13M10.3 11v5M13.7 11v5";
const CHECK = "m5 12.5 4.5 4.5L19 7.5";

const ITEM = '[role^="menuitem"]';

/** On the page's color, resting or hovered. */
export const ITEM_CLASS =
	"text-stone-900 hover:bg-stone-200 dark:text-stone-100 dark:hover:bg-stone-800";
/** What cannot be undone. */
export const DANGER_CLASS =
	"text-red-700 hover:bg-stone-200 dark:text-red-300 dark:hover:bg-stone-800";
/** Closer together when large letters leave little room. */
const item =
	"flex min-h-11 w-full items-center gap-[min(--spacing(3),3.75vw)] rounded-lg px-[min(--spacing(3),3.75vw)] text-left font-medium text-sm focus-visible:shadow-none focus-visible:-outline-offset-3";

/** The items, over the page. Only the arrows go from one to another: for `Tab` the menu is a single stop, its button. */
function Items({
	id,
	kids,
	onErase,
	onClose,
}: {
	id: string;
	kids: boolean;
	onErase: () => void;
	onClose: () => void;
}) {
	const menu = useRef<HTMLDivElement>(null);
	const soundOn = useSoundOn();
	const chosen = appearance.use();
	const navigate = useNavigate();
	const items = () => [
		...(menu.current?.querySelectorAll<HTMLElement>(ITEM) ?? []),
	];
	// biome-ignore lint/correctness/useExhaustiveDependencies: only when it opens
	useLayoutEffect(() => items()[0]?.focus({ preventScroll: true }), []);

	const onKeyDown = (event: KeyboardEvent) => {
		pressOnce(event);
		const all = items();
		const at = all.indexOf(document.activeElement as HTMLElement);
		const to =
			isAlone(event) &&
			{
				ArrowDown: at + 1,
				ArrowUp: at === -1 ? -1 : at - 1,
				Home: 0,
				End: -1,
			}[event.key];
		if (typeof to === "number") {
			event.preventDefault();
			all.at(to % all.length)?.focus();
		}
		if (event.key === "Escape") event.preventDefault();
		// `Tab` goes on from the button, which has the focus again.
		if (event.key === "Escape" || event.key === "Tab") onClose();
	};

	return (
		<>
			{/* A tap outside closes the menu, and does nothing else. */}
			<button
				aria-hidden="true"
				className="fixed inset-0 z-30 cursor-default"
				data-menu-shade
				onClick={onClose}
				tabIndex={-1}
				type="button"
			/>
			<div
				aria-label="Menú"
				className="absolute top-full right-1 z-40 -mt-1.5 max-h-[calc(100dvh-100%-env(safe-area-inset-top)-env(safe-area-inset-bottom)-0.25rem)] w-56 max-w-[calc(100%-0.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-stone-300 bg-stone-50 p-1.5 shadow-xl dark:border-stone-700 dark:bg-stone-900"
				id={id}
				// Safari gives the focus of a click to the menu, not to the item.
				onClick={({ target }) =>
					(target as Element).closest<HTMLElement>(ITEM)?.focus()
				}
				onKeyDown={onKeyDown}
				ref={menu}
				role="menu"
				tabIndex={-1}
			>
				<button
					aria-checked={soundOn}
					className={`${item} ${ITEM_CLASS}`}
					onClick={toggleSound}
					role="menuitemcheckbox"
					tabIndex={-1}
					type="button"
				>
					<SoundIcon on={soundOn} />
					{SOUND_NAME}
					<Knob on={soundOn} />
				</button>
				<Line />
				<fieldset>
					<legend className="px-3 pt-1.5 pb-1 text-xs text-stone-600 dark:text-stone-400">
						Apariencia
					</legend>
					{LOOKS.map(({ is, name, icon }) => (
						<button
							aria-checked={is === chosen}
							className={`${item} ${ITEM_CLASS} aria-checked:font-bold`}
							key={is}
							onClick={() => appearance.set(is)}
							role="menuitemradio"
							tabIndex={-1}
							type="button"
						>
							<LineIcon path={icon} />
							{name}
							{is === chosen ? (
								<LineIcon
									className="ml-auto size-5 shrink-0"
									path={CHECK}
									width={3}
								/>
							) : null}
						</button>
					))}
				</fieldset>
				{kids ? null : (
					<>
						<Line />
						<button
							className={`${item} ${ITEM_CLASS}`}
							onClick={() => {
								onClose();
								void navigate({ to: "/privacidad" });
							}}
							role="menuitem"
							tabIndex={-1}
							type="button"
						>
							<LineIcon path={SHIELD} />
							Privacidad
						</button>
						<Line />
						<button
							aria-haspopup="dialog"
							className={`${item} ${DANGER_CLASS}`}
							onClick={onErase}
							role="menuitem"
							tabIndex={-1}
							type="button"
						>
							<LineIcon path={TRASH} />
							Borrar progreso
						</button>
					</>
				)}
			</div>
		</>
	);
}

function Line(): ReactNode {
	return <hr className="my-1.5 border-stone-200 dark:border-stone-800" />;
}

/**
 * The settings, behind the last button of the top bar. The kids section has
 * neither the reset, where a child would delete the progress of the whole
 * device, nor the page about privacy: nothing is counted there. It opens under
 * the whole bar, not under its button, which large letters can push past the
 * edge of the screen. What does not fit under the bar scrolls.
 */
export function Menu({
	className,
	kids,
}: {
	className: string;
	kids: boolean;
}) {
	const button = useRef<HTMLButtonElement>(null);
	const open = useMenu();
	const [erased, setErased] = useState(false);
	const pathname = useLocation({ select: (location) => location.pathname });

	// The browser's back button leaves the page with the menu open.
	// biome-ignore lint/correctness/useExhaustiveDependencies: at every other page
	useEffect(() => setMenu(null), [pathname]);
	useEffect(() => {
		if (!erased) return;
		const timer = setTimeout(() => setErased(false), TOAST_MS);
		return () => clearTimeout(timer);
	}, [erased]);

	/** First off the page: nothing behind an open dialog takes the focus. */
	const close = () => {
		flushSync(() => setMenu(null));
		button.current?.focus({ preventScroll: true });
	};

	return (
		<div className={className}>
			<button
				aria-controls={open === "menu" ? "menu" : undefined}
				aria-expanded={open === "menu"}
				aria-haspopup="menu"
				aria-label="Menú"
				className={`${ROUND_CLASS} aria-expanded:bg-stone-200 dark:aria-expanded:bg-stone-800`}
				onClick={() => setMenu("menu")}
				onKeyDown={pressOnce}
				ref={button}
				title="Menú"
				type="button"
			>
				<LineIcon path="M4 6.5h16M4 12h16M4 17.5h16" />
			</button>
			{open === "menu" ? (
				<OverPage onClose={() => setMenu(null)}>
					<Items
						id="menu"
						kids={kids}
						onClose={close}
						onErase={() => setMenu("erase")}
					/>
				</OverPage>
			) : null}
			{open === "erase" ? (
				<OverPage onClose={() => setMenu(null)}>
					<EraseProgress
						onClose={close}
						onErase={() => {
							resetProgress();
							close();
							setErased(true);
						}}
					/>
				</OverPage>
			) : null}
			<Toast live message={erased ? "Progreso borrado" : null} />
		</div>
	);
}
