# Site statistics

The published site counts visits and games with GoatCounter, through a small sender (`src/metrics/`), without its script. Why, and the list of names: [record 24](../../../../docs/adr/0024-visits-and-games-are-counted-by-a-sender-of-our-own.md).

## Sub-features

- **Visits:** `/`, `/archivo` and `/rompecabezas`, a second after the page has loaded and then at once from page to page, never while the router is loading the next one. The same page counts again after 8 hours, for an app that stays open.
- **Games:** `play` and `<type>-started` at the first guess; `<type>-won` or `<type>-lost`, with `tips-0` to `tips-3`, and `<type>-tips` at the end. Once per device: a reload, an old result and other tabs add nothing.
- **Left out:** the kids section, any address but the published one, path included, the site inside a frame, a browser that a script drives (`navigator.webdriver`), the page about privacy, and a device with `Contar este dispositivo` off on that page ([menu.md](./menu.md)). `#toggle-goatcounter` in the address does the same and says so; the switch follows it, also in another tab.
- **Lost for good:** a count without a network or with an ad blocker. The service worker does not touch it.

## Driving it with Playwright

`pnpm smoke metrics` runs it all. By hand:

- **Never let a request reach the counter.** `openBrowser` keeps Chromium from finding it; in WebKit, route `*.goatcounter.com` yourself.
- The game counts only under `https://ernestor.github.io/conexiones/`. `publishedPhone` in `scripts/smoke/metrics.ts` opens that address and answers it from the build under test with `context.route`, also for the service worker, and makes `navigator.webdriver` false.
- A count is a `POST` to `https://ernestor.goatcounter.com/count`: `p` name, `t` title, `e` an event, `ns` counted every time, `r` how many tips.
- In every other part, a context that tries to count fails its journey (`visitorsOf`).

## Gotchas

- GoatCounter, not the page, drops repeated visits: a reload sends the page again, also one that the page does by itself, for a new release or a [month that is gone](./months.md).
- A page without its month counts as a visit and never as a game (`lateMonthCountsJourney`): `play`, `-started` and the results come from `Game`, which is not there without its puzzle.
- The dashboard is the owner's. Whether a count shows there can only be seen after a deploy.
