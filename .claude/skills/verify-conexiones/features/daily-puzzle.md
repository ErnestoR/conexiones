# Daily puzzles and locks

Each puzzle opens on the `date` in its file, at midnight where the player is, and stays open. The home page shows the puzzles of today's date, at most one of each type, or those of the latest date before it when today has none (`currentDate` and `puzzlesOn` in `src/game/daily.ts`).

## Sub-features

- Heading `Rompecabezas de hoy · #<id>`, with the tier meter beside it (see [difficulty.md](./difficulty.md)). On a day without puzzles it is `Rompecabezas #<id>`, with `Hoy no hay rompecabezas nuevos: juega los del …` above.
- The board starts on the day's first puzzle that is not finished, in the order easy, medium, hard, pictogram.
- Day switch, under the heading when the day has more than one: a link per puzzle with its mark, type and result. On the home page it changes the board (`?numero=<id>`); on a puzzle's own page it goes to the other one's page. The end screen offers the next unfinished one, `Siguiente: Media`.
- Skeleton while the client decides what today is (the routes are prerendered; only the game inside them is client-only).
- Locked puzzle: its number, meter, theme and `Se abre a la medianoche, al empezar el …`. The board takes its place at midnight, without loading. No built page has a puzzle's words, locked or not.
- Home page at midnight: the board stays, and `¡Ya se abrieron los del …!` with a `Jugar` button appears. Coming back to an open app shows the new day by itself (`useDayInPlay`).
- Streak: the first win of the day adds one; a loss resets it only once the day has nothing left to win.
- `Hoy` badge in the archive on the title of today's puzzles, and a tint around them.

## How to get to it (user POV)

Open `/conexiones/`. The nav link `Hoy` returns here. For a lock, open `/conexiones/rompecabezas/<id>` of a puzzle with a later date (`pnpm schedule:puzzles` lists them).

## Driving it with Playwright

The day switch is `getByRole("navigation", { name: /^Rompecabezas del / })`, with a link for each puzzle (`Fácil, Sin jugar`), the one on the board with `aria-current`. A locked puzzle has no `Tablero`.

`pnpm smoke days`. `dailyPuzzlesJourney` pins every kind of day; `lockedJourney` opens each locked link both ways (its own page and `404.html`) and compares all built pages: without their numbers and the names of their month's files, only text and pictograms may differ; `midnightJourney` starts seconds before midnight on a locked page, the home page and the archive; `lateWinJourney` wins a day's second puzzle at 00:02, which still counts for that day; `timeZoneJourney` uses four `timezoneId`s; `daySwitchJourney` plays through the switch, and the focus follows to the new heading; the switch is one row from 320 px up, also with text at 125%, and two when larger letters need them.

## Gotchas

- The prerendered HTML has a skeleton where the board goes; assertions must wait for hydration.
- What "today" shows depends on the date, so pin it, and take what to expect from `puzzlesFor(day)` or `todayId(day)`.
- `setFixedTime` freezes the date: use `install({ time })` when midnight has to come.
- After a real freeze of the page, an installed clock fires every tick that it missed at once, and a browser only one. Test a freeze with the browser's own timers, or with a paused clock and `page.clock.fastForward`, which fires one too.
- The words are in the site's files and in the repository. A lock is a courtesy, not a secret ([record 0014](../../../../docs/adr/0014-each-puzzle-has-its-date-and-opens-at-midnight.md)).
