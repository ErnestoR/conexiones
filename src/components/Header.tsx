import { Link, useMatchRoute, useParams } from "@tanstack/react-router";
import { puzzleOf } from "~/data/puzzles";
import { PRIMARY_CLASS } from "./Controls";
import { KidsIcon } from "./KidsIcon";
import { ListLink } from "./ListLink";
import { Menu } from "./Menu";

const pill = "rounded-full hover:bg-stone-200 dark:hover:bg-stone-800";
/** The box behind the text is 32px tall; a tap counts 4px above and below it too. */
const navLink = `${pill} relative min-w-[40px] px-3 py-1.5 text-center font-medium text-sm [&.active]:bg-stone-900 [&.active]:text-stone-50 [&.active]:forced-color-adjust-none dark:[&.active]:bg-stone-100 dark:[&.active]:text-stone-900 after:absolute after:inset-x-0 after:-inset-y-1 max-[359px]:px-[min(--spacing(2),2.5vw)]`;
/** While in the section, dark on an amber disc in both modes: light on dark, its hair would turn white. */
const kidsLink = `${pill} -my-1 flex size-10 items-center justify-center [&.active]:bg-amber-300 [&.active]:text-stone-900 [&.active]:ring-1 [&.active]:ring-stone-900 [&.active]:forced-color-adjust-none`;

/** Past the bar and the day's other puzzles: to the first tile or, without a board, to the page's heading. */
function skip() {
	const main = document.querySelector("main");
	const heading = main?.querySelector("h1");
	if (heading) heading.tabIndex = -1;
	(main?.querySelector<HTMLElement>("[data-word]") ?? heading)?.focus();
}

/**
 * The title, the links between pages and the menu. The kids section has
 * links of its own, which stay in it; the title leads back to the ordinary game.
 * `shell`: the page built for no URL in particular, which has the ordinary links.
 */
export function Header({ shell }: { shell: boolean }) {
	const matchRoute = useMatchRoute();
	const { id } = useParams({ strict: false });
	const kids = !shell && matchRoute({ to: "/ninos", fuzzy: true }) !== false;
	return (
		<header className="page-changes:[view-transition-name:bar] border-b border-stone-200 dark:border-stone-800">
			{/* The first stop of the keyboard, out of sight until it gets there. */}
			<button
				className={`${PRIMARY_CLASS} absolute top-[calc(0.5rem+env(safe-area-inset-top))] left-[calc(0.5rem+env(safe-area-inset-left))] z-10 not-focus:sr-only`}
				data-skip
				onClick={skip}
				type="button"
			>
				Saltar al contenido
			</button>
			{/* Under 360px everything is a little closer, to stay on one line down to 320px. On a narrower or enlarged screen the links and the menu drop, whole, under the title, and with very large letters the margins shrink and `Niños` can drop too. */}
			<div className="relative mx-auto flex max-w-lg flex-wrap items-center justify-between gap-y-2 px-[min(--spacing(4),5vw)] py-3">
				<div className="flex flex-wrap items-center gap-1.5 max-[359px]:gap-1">
					<Link
						className="text-xl font-black tracking-tight max-[359px]:text-lg"
						to="/"
					>
						Conexiones
					</Link>
					<Link
						aria-label="Niños"
						className={kidsLink}
						title="Niños"
						to="/ninos"
					>
						<KidsIcon className="size-6" />
					</Link>
				</div>
				<div className="ml-auto flex items-center">
					<nav aria-label="Principal" className="flex gap-1 max-[359px]:gap-0">
						<Link
							activeOptions={{ exact: true, includeSearch: false }}
							className={navLink}
							to={kids ? "/ninos" : "/"}
						>
							Hoy
						</Link>
						<ListLink
							className={navLink}
							from={puzzleOf(Number(id))}
							kids={kids}
						>
							{kids ? "Días" : "Archivo"}
						</ListLink>
					</nav>
					{/* Its margin reaches into the page's, so that the icon, not the box around it, ends where the page does. */}
					<Menu
						className="-my-1.5 -mr-[min(--spacing(3),3.75vw)]"
						kids={kids}
					/>
				</div>
			</div>
		</header>
	);
}
