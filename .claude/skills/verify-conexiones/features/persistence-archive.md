# Persistence and archive

Progress per puzzle (tile order, guesses) and overall stats live in localStorage under `conexiones:*`. The archive lists every puzzle with its status: `Sin jugar`, `En curso`, `Resuelto`, `Fallido`, plus a `Hoy` badge and an `Aleatorio` button that opens an unplayed puzzle.

## How to get to it (user POV)

Play a few moves, reload the page. Open `Archivo` in the header.

## Driving it with Playwright

After a solve on `/conexiones/rompecabezas/902`, `page.reload()` and assert the solved bar and tile count again. Then `goto("/conexiones/archivo")` and wait for `getByRole("link", { name: /Rompecabezas #902/ }).getByText("En curso")`.

## Gotchas

- Statuses render after hydration (`useHydrated`), so wait for the text rather than asserting immediately.
- A fresh browser context has empty storage; the smoke script relies on the same page across steps.
