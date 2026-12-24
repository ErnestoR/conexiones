import { Link } from "@tanstack/react-router";

const navLink =
	"rounded-full px-3 py-1.5 font-medium text-sm hover:bg-stone-200 dark:hover:bg-stone-800 [&.active]:bg-stone-900 [&.active]:text-stone-50 dark:[&.active]:bg-stone-100 dark:[&.active]:text-stone-900";

export function Header() {
	return (
		<header className="border-b border-stone-200 dark:border-stone-800">
			<div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
				<Link className="text-xl font-black tracking-tight" to="/">
					Conexiones
				</Link>
				<nav aria-label="Principal" className="flex gap-1">
					<Link
						activeOptions={{ exact: true, includeSearch: false }}
						className={navLink}
						to="/"
					>
						Hoy
					</Link>
					<Link className={navLink} to="/archivo">
						Archivo
					</Link>
				</nav>
			</div>
		</header>
	);
}
