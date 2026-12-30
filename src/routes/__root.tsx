import {
	createRootRoute,
	HeadContent,
	Outlet,
	ScriptOnce,
	Scripts,
	useHydrated,
	useRouter,
} from "@tanstack/react-router";
import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import { keepPainted, PAINT_FIRST, repaint } from "~/components/appearance";
import {
	BareBar,
	ErrorPage,
	NotFound,
	WITHOUT_CODE,
} from "~/components/ErrorPage";
import { Header } from "~/components/Header";
import { FOCUS_CLASS } from "~/components/levels";
import { Part } from "~/components/Part";
import { TroubleNotice } from "~/components/TroubleNotice";
import { useLastInput } from "~/components/useLastInput";
import { usePageFocus } from "~/components/usePageFocus";
import { askForTheMonth } from "~/data/months";
import { useVisits } from "~/metrics/page";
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
	errorComponent: RootError,
	notFoundComponent: () => <NotFound />,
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

/** Goes on behind every page and shows nothing. */
function Behind({ run }: { run: () => void }) {
	run();
	return null;
}
const BEHIND = [
	useLastInput,
	useVisits,
	() => useEffect(startOffline, []),
	() => useLayoutEffect(keepPainted, []),
];

/** The name of a page that a link in the top bar has opened, for a screen reader. */
function Opened() {
	return (
		<p className="sr-only" role="status">
			{usePageFocus()}
		</p>
	);
}

/** Each part is on its own, so that an error in one leaves the others. The pages have the router's boundary, with `ErrorPage`. */
function RootComponent() {
	const shell = useShell();
	return (
		<RootDocument shell={shell}>
			<Part instead={<BareBar />}>
				{/* The shell's header marks `Hoy`. A new key draws it again, because hydration does not correct attributes. */}
				<Header key={shell ? "shell" : "page"} shell={shell} />
			</Part>
			{shell ? null : <Outlet />}
			<Part>
				<Opened />
			</Part>
			{BEHIND.map((run, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: always the same ones
				<Part key={i}>
					<Behind run={run} />
				</Part>
			))}
			<Part>
				<TroubleNotice />
			</Part>
		</RootDocument>
	);
}

const BODY_CLASS =
	"safe-p-0 min-h-dvh bg-stone-50 text-stone-900 antialiased dark:bg-stone-900 dark:text-stone-100";

/** When the document itself broke: another one, with nothing of the first but its styles. */
function RootError({ error }: { error: unknown }) {
	useLayoutEffect(repaint, []);
	return (
		<html className={FOCUS_CLASS} lang="es" suppressHydrationWarning>
			<head>
				<meta
					content="width=device-width, initial-scale=1, viewport-fit=cover"
					name="viewport"
				/>
				<title>Conexiones</title>
				<link href={appCss} rel="stylesheet" />
			</head>
			<body className={BODY_CLASS}>
				<BareBar />
				<ErrorPage error={error} />
			</body>
		</html>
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
		// The script in its head marks it before React takes the page over.
		<html
			className={FOCUS_CLASS}
			data-shell={shell ? "" : undefined}
			lang="es"
			suppressHydrationWarning
		>
			<head>
				{/* It also adds the `theme-color` of the browser's bars. */}
				<ScriptOnce>{`${PAINT_FIRST};${WITHOUT_CODE}`}</ScriptOnce>
				<script async src={askForTheMonth} />
				<HeadContent />
			</head>
			<body className={BODY_CLASS}>
				{children}
				<Scripts />
			</body>
		</html>
	);
}
