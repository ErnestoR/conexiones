---

name: verify-conexiones
description: Drive the Conexiones web game (static site under /conexiones/) the way a player does and capture proof. Use after any change to the game, routes, puzzle loading or build output, and when a task says "verify", "prove it works" or "screenshot".
---

# Verify Conexiones

The production build in `dist/client` is what players get: GitHub Pages serves it under `/conexiones/`, with `404.html` for unknown paths, and a service worker keeps a copy on each device. Verify against that build, never only against `pnpm dev`.

## Launch

```sh
pnpm install
pnpm exec playwright install chromium-headless-shell webkit   # once per machine; WebKit is for changes and some journeys of a11y and months
pnpm check
pnpm build                                                    # ends with "✔ release <id>" and what the first board needs
PORT=4180 pnpm smoke <part>                                   # pnpm smoke --list prints the parts; without one, all of them
```

`pnpm smoke` starts its own server, a local GitHub Pages (`scripts/pages-server.ts`), on port 4173 unless `PORT` says otherwise, and stops it. Parts can run side by side, each with its own `PORT`. If a port is taken, choose another: it may be another workspace's. Kill only what you started. For a look by hand, `pnpm preview` serves the build on the same port.

## Drive

`scripts/smoke/<part>.ts` has the journeys of each part: open only the one you need. Where a new one goes: [browser-tests.md](../../rules/browser-tests.md). For a look of your own, write a throwaway script in `.context/tmp`:

```ts
import { openBrowser } from "../../scripts/silent-browser.ts";
const browser = await openBrowser("webkit"); // or "chromium", and Playwright's launch options
```

**Nobody may hear a test, and none may reach the counter.** Never call `chromium.launch` or `webkit.launch`: Playwright mutes only a headless Chromium. In a browser that the helper cannot open, set `conexiones:sound` to `false` in localStorage before the page loads, and leave the switch alone: turning it on plays the sound.

What every script needs to know; the rest is in the [feature pages](./features/README.md):

- **The tutorial** covers the board of somebody new. Set `conexiones:tutorial` and `conexiones:tutorial:kids` to `true` in localStorage before the page loads.
- **The day** decides what is open: `page.clock.setFixedTime` for a day, `page.clock.install({ time })` to watch midnight pass. Contexts of `pnpm smoke` start at noon of the last date with a puzzle. To see a state without playing it, seed `conexiones:puzzle:<id>` (`savedGame`).
- **Board:** `getByLabel("Tablero")`; in it, a tile is `getByRole("button", { name: "<Word>", exact: true })`, by the stored word, not in capitals. Then `Enviar`, `Mezclar`, `Deseleccionar todo`. A wrong guess stays selected: clear it before the next one.
- **What cannot be pressed** has `aria-disabled`, not `disabled`. Playwright's auto-wait and `isEnabled()` know it, the CSS `:disabled` does not.
- **Toasts** need `exact: true`: a hidden `status` says the same with more in it.
- **Dialogs** are modal `<dialog>`s, closed with `Escape`. After a loss the end screen waits 20 s: press `Ver resultado`.
- **Changes of page** are animated. The new page works at once, but a screenshot right after a tap shows the middle of it, and in WebKit without the new page: ask for `reducedMotion: "reduce"` when the animation is not the point ([page-changes.md](./features/page-changes.md)).
- **Routes:** `/conexiones/`, `/archivo` (`?mes=2026-12`, `?dificultad=facil`), `/rompecabezas/<id>`, `/ninos`, `/ninos/<id>`, `/ninos/dias`, `/privacidad`. `?spa` on the smoke server forces the `404.html` way in. They are prerendered without a board, so wait for it.
- **The service worker** is blocked but in `offline` and a few journeys, so each one is a first visit.

## Evidence

- `pnpm smoke` prints one `✔` for each journey. A failure exits with 1 and logs what the pages showed, with puzzle texts replaced by their place (`‹#12 blue word 3›`): look the word up in `puzzles/` and do not quote it.
- Screenshots go to `EVIDENCE_DIR` (`.context/tmp` by default); `VIDEO_DIR=<dir>` records a clip. **Only these are safe to share,** because their puzzles are invented or not shown: `kids-*`, `help-*`, `tutorial-*`, `menu-*`, `erase-*`, `privacy-*`, `month-lost*`, `calendar-focus-*`, `archive-focus-*`, `error-*`, `install-help`, `safe-area-end`. Any other can show a real puzzle.
- For a report, copy what you need to `.context/`. For a pull request: [pull-request-screenshots.md](./pull-request-screenshots.md).
- Go the player's way (tap, `Enviar`), capture the action and the state after it, and prove what is saved by reloading. Never pass by weakening an assertion.
