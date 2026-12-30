# Deep links on GitHub Pages

Every route is a static file: `/conexiones/archivo/index.html` (a placeholder: what is open depends on the player's date), `/conexiones/rompecabezas/<id>/index.html`, one per playable puzzle, locked or not (`pages` in `vite.config.ts`), under `ninos/` for a [kids](./kids.md) one. Unknown paths get `404.html`, which is the SPA shell (`<html data-shell>`: a header and nothing else), and the client router renders the right page (or the not-found message). Once the service worker is installed, it answers every page but `/` with the same shell, from the device (see [offline.md](./offline.md)).

## How to get to it (user POV)

Paste `https://ernestor.github.io/conexiones/rompecabezas/<id>` into a phone browser, with an id from `puzzles/`.

## Driving it with Playwright

`goto("/conexiones/rompecabezas/<id>")` must return 200 and show the heading, and the board or, before the puzzle's date, when it opens (see [daily-puzzle.md](./daily-puzzle.md)). An id that is not a playable puzzle (above the highest one, non-numeric, or a placeholder once real puzzles exist) returns 404 and shows `Ese rompecabezas no existe`; any other unknown path shows `Página no encontrada`. Both have a link to the puzzles of today, in the kids section to its own. `goto("/conexiones/rompecabezas/<id>?spa")` forces the smoke server to serve `404.html`; the page must still show 16 tiles.

## Gotchas

- GitHub Pages serves `404.html` with HTTP 404; that is expected, assert on content.
- The shell marks `Hoy` in the header, because it was rendered for `/`. `useShell` in `src/routes/__root.tsx` draws nothing else until React has taken over, then draws the header again. No page error is tolerated on any URL.
- GitHub Pages redirects a folder without its slash (`/archivo`) to the one with it, and so does the smoke server; the worker does not.
