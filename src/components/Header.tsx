import { Link, useMatchRoute } from "@tanstack/react-router";
import { KidsIcon } from "./KidsIcon";

const pill =
	"rounded-full hover:bg-stone-200 dark:hover:bg-stone-800 [&.active]:bg-stone-900 [&.active]:text-stone-50 dark:[&.active]:bg-stone-100 dark:[&.active]:text-stone-900";
const navLink = `px-3 py-1.5 font-medium text-sm ${pill}`;

/**
 * The title and the links between pages. The kids section has links of its
 * own, which stay in it; the title leads back to the ordinary game. `shell`:
 * the page built for no URL in particular, which has the ordinary links.
 */
export function Header({ shell }: { shell: boolean }) {
	const matchRoute = useMatchRoute();
	const kids = !shell && matchRoute({ to: "/ninos", fuzzy: true }) !== false;
	return (
		<header className="border-b border-stone-200 dark:border-stone-800">
			<div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
				<div className="flex items-center gap-1.5">
					<Link className="text-xl font-black tracking-tight" to="/">
						Conexiones
					</Link>
					<Link
						aria-label="Niños"
						className={`-my-1 flex size-10 items-center justify-center ${pill}`}
						title="Niños"
						to="/ninos"
					>
						<KidsIcon className="size-6" />
					</Link>
				</div>
				<nav aria-label="Principal" className="flex gap-1">
					<Link
						activeOptions={{ exact: true, includeSearch: false }}
						className={navLink}
						to={kids ? "/ninos" : "/"}
					>
						Hoy
					</Link>
					{kids ? (
						<Link className={navLink} to="/ninos/dias">
							Días
						</Link>
					) : (
						<Link className={navLink} to="/archivo">
							Archivo
						</Link>
					)}
				</nav>
			</div>
		</header>
	);
}
