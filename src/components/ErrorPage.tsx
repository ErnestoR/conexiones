import { type ReactNode, useEffect, useRef, useState } from "react";
import { hasProgress } from "~/game/storage";
import { PRIMARY_CLASS, SECONDARY_CLASS } from "./Controls";
import { hasFailedBefore, isInKids, reloadAfter } from "./trouble";

const BASE = import.meta.env.BASE_URL;

/** A plain link, which loads the page from nothing: the router may be what is broken. */
function Way({ to, children }: { to: string; children: ReactNode }) {
	return (
		<a className={SECONDARY_CLASS} href={BASE + to}>
			{children}
		</a>
	);
}

const ToToday = () =>
	isInKids() ? (
		<Way to="ninos">Ir al de hoy</Way>
	) : (
		<Way to="">Ir a los de hoy</Way>
	);

const PAGE_CLASS = "mx-auto max-w-lg px-4 py-4";
const BOX_CLASS =
	"flex flex-col items-center gap-3 rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center text-balance dark:border-stone-700";
const WAYS_CLASS = "mt-2 flex flex-wrap justify-center gap-2";

/**
 * In the place of a page that broke. It needs nothing of that page, of the
 * router or of the network. It never loads anything again by itself, so there is
 * no loop, and never touches what is saved.
 */
export function ErrorPage({ error }: { error: unknown }) {
	const heading = useRef<HTMLHeadingElement>(null);
	const [again] = useState(() => hasFailedBefore(error));
	const kids = isInKids();
	// What had the focus went away with the page. A screen reader says the title for it, and the rest as an alert: all of it once.
	useEffect(() => heading.current?.focus(), []);
	return (
		<main className={`page-opens:[view-transition-name:puzzle] ${PAGE_CLASS}`}>
			<div className={BOX_CLASS}>
				<h1 className="text-lg font-bold" ref={heading} tabIndex={-1}>
					{again ? "Volvió a fallar" : "Algo salió mal"}
				</h1>
				<p role="alert">
					{again
						? "Prueba más tarde, o juega otro rompecabezas."
						: kids
							? "No hiciste nada malo. Toca el botón para cargar la página otra vez."
							: "No es culpa tuya. Vuelve a cargar la página para seguir jugando."}
					{hasProgress() ? " Lo que ya jugaste sigue guardado." : null}
				</p>
				<div className={WAYS_CLASS}>
					<button
						className={PRIMARY_CLASS}
						onClick={() => reloadAfter(error)}
						type="button"
					>
						Volver a cargar
					</button>
					<ToToday />
					{again ? (
						kids ? (
							<Way to="ninos/dias">Otros días</Way>
						) : (
							<Way to="archivo">Ver el archivo</Way>
						)
					) : null}
				</div>
			</div>
		</main>
	);
}

/**
 * For the top of every built page, as text: when the game's code does not
 * arrive, nothing else here can run, and the page would wait for ever. It says
 * the same as `LoadFailed`, the first time that it fails. The code itself does
 * not carry it. Only for our own script: extensions add theirs to a page whose
 * game is running, and other projects share the origin.
 */
export const WITHOUT_CODE = !import.meta.env.SSR
	? ""
	: `addEventListener("error",({target})=>{if(target.type!=="module"||!target.src?.startsWith(location.origin+"${BASE}"))return;const main=document.querySelector("main")??document.body.appendChild(document.createElement("main"));main.className="${PAGE_CLASS}";main.innerHTML='<div class="${BOX_CLASS}"><div role="alert"><h1 class="text-lg font-bold">No pudimos cargar el juego</h1><p class="mt-3">Revisa tu conexión a internet e inténtalo de nuevo. Lo que ya jugaste sigue guardado.</p></div><button class="${PRIMARY_CLASS} mt-2" onclick="location.reload()" type="button">Volver a cargar</button></div>'},true)`;

/** For an address that leads nowhere. */
export function NotFound({
	title = "Página no encontrada",
	children = "Esta dirección no existe. Revisa que esté bien escrita.",
}: {
	title?: string;
	children?: ReactNode;
}) {
	return (
		<main className={PAGE_CLASS}>
			<div className={BOX_CLASS}>
				<h1 className="text-lg font-bold">{title}</h1>
				<p>{children}</p>
				<div className={WAYS_CLASS}>
					<ToToday />
				</div>
			</div>
		</main>
	);
}

/** In the place of the top bar, when that is what broke: the way to the home page. */
export function BareBar() {
	return (
		<header className="border-b border-stone-200 dark:border-stone-800">
			<div className="mx-auto max-w-lg px-4 py-3">
				<a className="text-xl font-black tracking-tight" href={BASE}>
					Conexiones
				</a>
			</div>
		</header>
	);
}
