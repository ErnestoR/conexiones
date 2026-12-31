# Install, offline play and updates

The site installs as an app and plays without a network after one visit. A service worker (`sw.js`, from `src/offline/worker/play.ts`) keeps the files listed in `release.json` in a cache per release. Every launch asks the site for `release.json` first, for at most three seconds, so a new deploy shows at once. Why it works this way: [record 9](../../../../docs/adr/0009-offline-play-asks-for-the-newest-deploy-first.md).

## Sub-features

- **Install help** at the end of the rules in `¿Cómo se juega?` (`Reglas`, then `Juega desde tu pantalla de inicio`), hidden when the page runs as the installed app (`display-mode: standalone`).
- **Offline:** the daily puzzle, the archive with its filters, every published puzzle, pictograms, tips and the win sound. Unknown URLs say so, as online.
- **A new deploy** shows on the next launch. If it cannot be had in three seconds, the kept release opens and the page reloads itself when the download ends, unless the player has touched it or has tiles selected; then it waits until they come back to the app.
- **Only what changed** is downloaded: the libraries, each month of puzzles and each month's new pictures are files of their own ([record 20](../../../../docs/adr/0020-an-update-downloads-only-what-changed.md)). `deployJourney` prints the size of an update.
- **When things fail:** an update that is cut off halfway changes nothing, and the next launch fetches the rest (`halfUpdateJourney`); a launch whose requests are lost does not hold up the next one; without room for a new release the page comes from the network; a copy that cannot be read is deleted and downloaded again.
- **An app left open** asks for a new release, and reads the date again, whenever it comes back into view.
- **Safe areas:** nothing under the notch or the home indicator.
- **Retiring:** with `OFFLINE_PLAY` off, `sw.js` removes itself and its caches.

## How to get to it (user POV)

Open the site once with a network, switch to airplane mode, open it again. To install: `Reglas`, in `¿Cómo se juega?`, says how on iPhone and Android.

## Driving it with Playwright

`pnpm smoke offline` runs it all. It builds two later deploys (`dist/next` and `dist/retired`, copies of the repo with an invented puzzle dated the day after the last one, which is today in that part), which takes a few seconds. By hand:

- Open a context with `serviceWorkers: "allow"`; the other parts block the worker, so each journey is a first visit. The worker is ready when `navigator.serviceWorker.controller` is not null: by then the whole release is on the device.
- `servePages(site, 0)` in `scripts/pages-server.ts` is a local GitHub Pages: set `network = "down"`; `"stuck"`, which answers once it is over; or `"lost"`, which never does (`sticks` picks the files for these two). Assign `site` to deploy another build. `log` has every answer with its size.
- A full phone: `Storage.overrideQuotaForOrigin` over CDP, a little above the current usage.
- Which files a page runs: listen to `requestfinished` on the context and skip the requests with a `serviceWorker()`, which are the worker's downloads. `performance` lists nothing under `page.clock`.
- Coming back to the app: set `document.visibilityState` and dispatch `visibilitychange` (`comeBack` in `scripts/smoke/shared/visitors.ts`).
- Chrome's own check of the manifest: `Page.getInstallabilityErrors` over CDP. A notch: `Emulation.setSafeAreaInsetsOverride`.
- WebKit: `playwright install webkit`, then the same steps with `openBrowser("webkit")`. Give it a `profile` folder, a new one for each phone: an ordinary context there is a private window, which has no HTTP cache, so it fetches everything twice, and loses its offline copy some seconds after its last page closes.
- WebKit again: wait for the worker (`untilOffline`) before you close a phone's first tab. Closed sooner, a tab opened after it may never learn that the site has a worker (a bug of WebKit's: `getRegistration()` finds none). There, without a network, a page that this tab had opened before comes from its memory without the worker, so without scripts or styles, until a reload. It needs a browser that knows no other site with a worker.

## Gotchas

- `pnpm preview` installs the worker in your own browser, on that port. It then answers for any other build served there, and with the server stopped. Clear it in the browser's developer tools (Application, Service Workers).
- `Shift` + reload skips the worker.
- Chromium cannot pretend to be installed, so `installJourney` applies the `standalone` rule to a tab.
- Not testable without a phone: the install menus, the home screen icon, the splash screen, the real notch, and that iOS keeps the app's data apart from Safari's.
