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
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: "Conexiones" },
			{
				name: "description",
				content:
					"Agrupa 16 palabras en 4 grupos de 4. Un rompecabezas nuevo cada día.",
			},
			{ name: "color-scheme", content: "light dark" },
			{
				name: "theme-color",
				content: "#fafaf9",
				media: "(prefers-color-scheme: light)",
			},
			{
				name: "theme-color",
				content: "#1c1917",
				media: "(prefers-color-scheme: dark)",
			},
		],
		links: [
			{ rel: "stylesheet", href: appCss },
			{
				rel: "icon",
				type: "image/svg+xml",
				href: `${import.meta.env.BASE_URL}favicon.svg`,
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
			</head>
			<body className="min-h-dvh bg-stone-50 text-stone-900 antialiased dark:bg-stone-900 dark:text-stone-100">
				{children}
				<Scripts />
			</body>
		</html>
	);
}
