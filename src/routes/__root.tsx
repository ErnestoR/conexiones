import {
	createRootRoute,
	HeadContent,
	Outlet,
	Scripts,
	useHydrated,
	useRouter,
} from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { Header } from "~/components/Header";
import { FOCUS_CLASS } from "~/components/levels";
import { useLastInput } from "~/components/useLastInput";
import { usePageFocus } from "~/components/usePageFocus";
import { askForTheMonth } from "~/data/months";
import { startOffline } from "~/offline/page";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{
				name: "viewport",
				// The page paints behind the notch and the home indicator; `styles.css` keeps its content clear of them.
				content: "width=device-width, initial-scale=1, viewport-fit=cover",
			},
			{ title: "Conexiones" },
			{
				name: "description",
				content:
					"Agrupa 16 palabras o imágenes en 4 grupos de 4. Rompecabezas nuevos cada día.",
			},
			{ name: "color-scheme", content: "light dark" },
			{ name: "apple-mobile-web-app-title", content: "Conexiones" },
		],
		links: [
			{ rel: "stylesheet", href: appCss },
			{
				rel: "icon",
				type: "image/svg+xml",
				href: `${import.meta.env.BASE_URL}favicon.svg`,
			},
			{
				rel: "apple-touch-icon",
				href: `${import.meta.env.BASE_URL}icons/apple-touch-icon.png`,
			},
			{
				rel: "manifest",
				href: `${import.meta.env.BASE_URL}manifest.webmanifest`,
			},
		],
	}),
	component: RootComponent,
	notFoundComponent: () => (
		<main className="mx-auto max-w-lg p-6 text-center">
			<h1 className="text-2xl font-bold">Página no encontrada</h1>
			<p className="mt-2">Esta ruta no existe.</p>
		</main>
	),
});

/**
 * True while the document is still the shell: the page built for no URL in
 * particular, which 404.html and the service worker answer with. What it shows
 * has to be what was built, whatever the URL, until React has taken it over.
 */
function useShell(): boolean {
	const router = useRouter();
	const hydrated = useHydrated();
	const [shell] = useState(() =>
		typeof document === "undefined"
			? router.isShell()
			: document.documentElement.dataset.shell !== undefined,
	);
	return shell && !hydrated;
}

function RootComponent() {
	const shell = useShell();
	const opened = usePageFocus();
	useLastInput();
	useEffect(startOffline, []);
	return (
		<RootDocument shell={shell}>
			{/* The shell's header marks `Hoy`. A new key draws it again, because hydration does not correct attributes. */}
			<Header key={shell ? "shell" : "page"} shell={shell} />
			{shell ? null : <Outlet />}
			<p className="sr-only" role="status">
				{opened}
			</p>
		</RootDocument>
	);
}

function RootDocument({
	children,
	shell,
}: {
	children: ReactNode;
	shell: boolean;
}) {
	return (
		<html className={FOCUS_CLASS} data-shell={shell ? "" : undefined} lang="es">
			<head>
				<meta charSet="utf-8" />
				{/* Before the stylesheet, which it would wait for. */}
				{/* biome-ignore lint/security/noDangerouslySetInnerHtml: written by the build, from the names of its files */}
				<script dangerouslySetInnerHTML={{ __html: askForTheMonth }} />
				<HeadContent />
				{/* Not in `head()`, which keeps only one tag per name. */}
				<meta
					content="#fafaf9"
					media="(prefers-color-scheme: light)"
					name="theme-color"
				/>
				<meta
					content="#1c1917"
					media="(prefers-color-scheme: dark)"
					name="theme-color"
				/>
			</head>
			<body className="safe-p-0 min-h-dvh bg-stone-50 text-stone-900 antialiased dark:bg-stone-900 dark:text-stone-100">
				{children}
				<Scripts />
			</body>
		</html>
	);
}
