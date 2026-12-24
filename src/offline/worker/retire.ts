/**
 * What `sw.js` becomes when `OFFLINE_PLAY` is off: it takes over from the
 * worker on each device, deletes its caches and removes itself. Saved games are
 * in localStorage, which it does not touch.
 */
import { deleteCaches } from "../releases.ts";

declare const self: ServiceWorkerGlobalScope;

self.addEventListener("install", () => {
	self.skipWaiting();
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		deleteCaches(self.caches).then(() => self.registration.unregister()),
	);
});
