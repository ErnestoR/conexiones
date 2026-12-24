/**
 * The service worker: opens the game from the copy on the device, after asking
 * the network whether there is a newer one. `scripts/build-offline.ts` bundles
 * it as `sw.js`. It knows nothing about any deploy (`release.json` does), so it
 * changes only when this logic does.
 */
import { HOME_PAGE, openReleases, SHELL_PAGE } from "../releases.ts";

declare const self: ServiceWorkerGlobalScope;

/** How long a launch waits for the network. After that it opens what it has, and the page moves to the new release when that arrives. */
const LAUNCH_WAIT_MS = 3000;

const base = new URL(self.registration.scope);
const releases = openReleases({
	caches: self.caches,
	fetch: self.fetch.bind(self),
	base: base.href,
});

self.addEventListener("install", (event) => {
	// Without a whole release there is nothing to serve: the install fails and the site works as if there were no worker.
	event.waitUntil(releases.refresh());
	self.skipWaiting();
});

self.addEventListener("activate", (event) => {
	event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
	const { request } = event;
	const { origin, pathname } = new URL(request.url);
	if (
		request.method !== "GET" ||
		origin !== base.origin ||
		!pathname.startsWith(base.pathname)
	)
		return;
	const file = decodeURIComponent(pathname.slice(base.pathname.length));
	if (request.mode !== "navigate") {
		event.respondWith(answer(request, file));
		return;
	}
	// An icon or `release.json` opened in a tab of its own is not a page of the app.
	if (/\.\w+$/.test(file)) return;
	const refreshed = releases.refresh().then(
		() => undefined,
		() => undefined,
	);
	// A download that outlasts the wait goes on behind the open page.
	event.waitUntil(refreshed);
	const page = file === "" ? HOME_PAGE : SHELL_PAGE;
	event.respondWith(
		Promise.race([refreshed, wait(LAUNCH_WAIT_MS)]).then(() =>
			answer(request, page),
		),
	);
});

/** A page asks whether the script it runs is part of the newest release, and hears back only when it is not. */
self.addEventListener("message", (event) => {
	const { script } = event.data as { script: string };
	event.waitUntil(
		releases.refresh().then(
			({ files }) => {
				if (!(script.slice(base.pathname.length) in files))
					event.ports[0]?.postMessage("old");
			},
			() => undefined,
		),
	);
});

async function answer(request: Request, file: string): Promise<Response> {
	return (await releases.read(file)) ?? fetch(request);
}

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
