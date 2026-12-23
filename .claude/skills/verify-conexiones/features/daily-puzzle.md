# Daily puzzle

The home page shows today's puzzle, chosen from the puzzle list by the player's local calendar date (`src/game/daily.ts`), cycling through the list.

## Sub-features

- Heading `Rompecabezas de hoy · #<id>`, with the tier meter beside it (see [difficulty.md](./difficulty.md)).
- Skeleton while the client decides which puzzle is today's (the route is prerendered; only the game inside it is client-only).
- The same save is shared with the puzzle's own page, and only daily results move the streaks.
- `Hoy` badge on the same puzzle in the archive.

## How to get to it (user POV)

Open `/conexiones/`. The nav link `Hoy` returns here.

## Driving it with Playwright

`page.goto(origin + "/conexiones/")`, then `getByRole("heading", { name: /Rompecabezas de hoy · #\d+/ }).waitFor()` and count `getByLabel("Tablero").getByRole("button")` (16).

## Gotchas

- The prerendered HTML is the SPA shell with a skeleton; assertions must wait for hydration.
- Which puzzle is "today" depends on the machine's date and `FIRST_DAY` (2026-12-23), so assert on the pattern, not a number. Dates before `FIRST_DAY` wrap to the end of the list. `page.clock.setFixedTime` pins a date for a deterministic check.
