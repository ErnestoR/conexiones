# Daily puzzle

The home page shows today's puzzle, chosen by the player's local calendar date from the schedule in `puzzles/rotation.json` (`dailyPuzzleId` in `src/game/daily.ts`), unless an event puzzle has that date (see [themes.md](./themes.md)). The deploy adds new ordinary puzzles to that schedule.

## Sub-features

- Heading `Rompecabezas de hoy · #<id>`, with the tier meter beside it (see [difficulty.md](./difficulty.md)).
- Skeleton while the client decides which puzzle is today's (the route is prerendered; only the game inside it is client-only).
- The same save is shared with the puzzle's own page, and only daily results move the streaks.
- `Hoy` badge on the same puzzle in the archive.
- On the date of an event puzzle, that puzzle instead of the scheduled one, which loses its turn; the other days do not move.
- An app left open shows the new day's puzzle when the player comes back to it, never at midnight during a game (`useToday`, `resumedAppJourney`).
- A puzzle without a day yet is in the archive and has its page, but is nobody's daily puzzle until its deploy schedules it.

## How to get to it (user POV)

Open `/conexiones/`. The nav link `Hoy` returns here.

## Driving it with Playwright

`page.goto(origin + "/conexiones/")`, then `getByRole("heading", { name: /Rompecabezas de hoy · #\d+/ }).waitFor()` and count `getByLabel("Tablero").getByRole("button")` (16).

## Gotchas

- The prerendered HTML has a skeleton where the board goes; assertions must wait for hydration.
- Which puzzle is "today" depends on the machine's date, so assert on the pattern, or pin a date with `page.clock.setFixedTime` and expect `dailyPuzzleId(rotation, events, dayOf("2026-12-31"))`. `dailyRotationJourney` does this for the first day of every entry, the day before it, the start of the next turn, and the days around every event. `pnpm schedule:puzzles` prints the coming days.
