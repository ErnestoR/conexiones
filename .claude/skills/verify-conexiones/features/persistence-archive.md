# Persistence and archive

Progress per puzzle (tile order, guesses, and whether the finished game was counted in the stats) and overall stats live in localStorage under `conexiones:*`. Solving a group and `Mezclar` both change the saved order; the selection is not saved. A finished puzzle reopens with its end screen; an invalid save resets to a fresh game. The archive lists every puzzle with its status: `Sin jugar` (also after only shuffling), `En curso`, `Resuelto`, `Fallido`, plus a `Hoy` badge and an `Aleatorio` button that opens an unplayed puzzle, or any puzzle once all are played.

## How to get to it (user POV)

Play a few moves, reload the page. Open `Archivo` in the header.

## Driving it with Playwright

After a solve on a puzzle page, `page.reload()` and assert the solved bar, the tile count and the mistakes again. Then `goto("/conexiones/archivo")` and wait for `getByRole("link", { name: /^Rompecabezas #<id>(?!\d)/ }).getByText("En curso")`.

## Gotchas

- Statuses render after hydration (`useHydrated`), so wait for the text rather than asserting immediately.
- A fresh browser context has empty storage; the smoke script relies on the same page across steps.
- The `Hoy` badge is an inline span with no space before it, so the link's accessible name reads `Rompecabezas #901Hoy …` on that puzzle's day. End the name pattern with `(?!\d)`, never with `\s` or `# Persistence and archive

Progress per puzzle (tile order, guesses, and whether the finished game was counted in the stats) and overall stats live in localStorage under `conexiones:*`. Solving a group and `Mezclar` both change the saved order; the selection is not saved. A finished puzzle reopens with its end screen; an invalid save resets to a fresh game. The archive lists every puzzle with its status: `Sin jugar` (also after only shuffling), `En curso`, `Resuelto`, `Fallido`, plus a `Hoy` badge and an `Aleatorio` button that opens an unplayed puzzle, or any puzzle once all are played.

## How to get to it (user POV)

Play a few moves, reload the page. Open `Archivo` in the header.

## Driving it with Playwright

After a solve on a puzzle page, `page.reload()` and assert the solved bar, the tile count and the mistakes again. Then `goto("/conexiones/archivo")` and wait for `getByRole("link", { name: /^Rompecabezas #<id>(?!\d)/ }).getByText("En curso")`.

## Gotchas

- Statuses render after hydration (`useHydrated`), so wait for the text rather than asserting immediately.
  .
