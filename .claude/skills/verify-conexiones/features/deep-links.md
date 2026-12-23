# Deep links on GitHub Pages

Every route is a static file: `/conexiones/archivo/index.html`, `/conexiones/rompecabezas/<id>/index.html`. Unknown paths get `404.html`, which is the SPA shell, and the client router renders the right page (or the not-found message).

## How to get to it (user POV)

Paste `https://ernestor.github.io/conexiones/rompecabezas/5` into a phone browser.

## Driving it with Playwright

`goto("/conexiones/rompecabezas/902")` must return 200 and show the heading. `goto("/conexiones/rompecabezas/999")` returns 404 and shows `Ese rompecabezas no existe`. `goto("/conexiones/rompecabezas/901?spa")` forces the smoke server to serve `404.html`; the page must still show 16 tiles.

## Gotchas

- GitHub Pages serves `404.html` with HTTP 404; that is expected, assert on content.
- The shell was rendered for `/`, so hydrating it at another URL triggers a recoverable React hydration warning while the client re-renders; the smoke script tolerates exactly that error on fallback navigations and nothing else.
