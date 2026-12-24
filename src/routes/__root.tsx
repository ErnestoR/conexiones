import {
	createRootRoute,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Header } from "~/components/Header";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{
				name: "viewport",
				// The page paints behind the notch and the home indicator; `styles.css` keeps its content clear of them.
				content: "width=device-width, initial-scale=1, viewport-fit=cover",
			},
			{ title: "Conexiones" },
			{
				name: "description",
				content:
					"Agrupa 16 palabras en 4 grupos de 4. Un rompecabezas nuevo cada día.",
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

function RootComponent() {
	return (
		<RootDocument>
			<Header />
			<Outlet />
		</RootDocument>
	);
}

function RootDocument({ children }: { children: ReactNode }) {
	return (
		<html lang="es">
			<head>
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
