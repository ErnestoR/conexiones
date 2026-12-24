/**
 * Whether the site installs its service worker. To retire it, set this to false
 * and deploy: `sw.js` then becomes `worker/retire.ts`, which removes the worker
 * and its caches from every device that opens the site. Keep it that way for
 * good, and never rename or delete `sw.js`: a device asks for that one URL, and
 * without an answer it keeps the worker it has.
 */
export const OFFLINE_PLAY = true;
