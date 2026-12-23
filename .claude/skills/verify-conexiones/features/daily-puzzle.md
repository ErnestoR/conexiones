# Daily puzzle

The home page shows today's puzzle, chosen from the puzzle list by the player's local calendar date (`src/game/daily.ts`), cycling through the list.

## Sub-features

- Heading `Rompecabezas de hoy · #<id>`.
- Skeleton while the client decides which puzzle is today's (the page is a client-only route).
- `Hoy` badge on the same puzzle in the archive.

## How to get to it (user POV)

Open `/conexiones/`. The nav link `Hoy` returns here.

## Driving it with Playwright

`page.goto(origin + "/conexiones/")`, then `getByRole("heading", { name: /Rompecabezas de hoy · #\d+/ }).waitFor()` and count `getByLabel("Tablero").getByRole("button")` (16).

## Gotchas

- The prerendered HTML is the SPA shell with a skeleton; assertions must wait for hydration.
- Which puzzle is "today" depends on the machine's date and `FIRST_DAY`, so assert on the pattern, not a number.
