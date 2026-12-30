# Results calendar

The top of the archive is a month: for every day, its number, its theme's icon, and one mark per puzzle with how it went. Everything comes from the saves on the device (`progressOf` in `src/game/progress.ts`), and how a game went also needs [the puzzles of its month](./months.md).

## Sub-features

- Marks, each with a shape of its own: `Resuelto`, `Fallido`, `En curso`, `Sin jugar`, `Bloqueado`. The legend under the month names them.
- Each type has its place in a day: easy and medium above, pictogram and hard below. A missing one leaves its place empty.
- Every day of a theme shows the icon, also before it has a puzzle. An open themed day has the theme's tint.
- An open day is a link: today's goes to the home page, another one to its first unfinished puzzle. A locked day, or one without puzzles, is not.
- `Mes anterior` and `Mes siguiente` go from the first month with a puzzle to the last one or the current one; it starts on the month of the latest open puzzle, so not on a new month that has none yet. `?mes=2026-12` keeps the month that the player chose, also an empty one; a month that does not exist counts as none. The [list under it](./persistence-archive.md) shows the same month.
- At midnight the new day opens by itself.

## How to get to it (user POV)

Open `Archivo` in the header.

## Driving it with Playwright

- A day: `calendarDay(page, "2026-12-24")` in `scripts/smoke.ts`; the name of its cell reads `24 de diciembre, hoy. Tema: Navidad. Fácil: resuelto. …`.
- `calendarJourney` (`pnpm smoke days`) seeds the four results, reads every day of every month from a day halfway through, and taps into a past day and today. `oldSavesJourney` starts from saves and stats made before puzzles had dates, one of them of a puzzle that is locked again, and wins today's: the streak goes on.
- `archiveLayoutJourney` (`pnpm smoke looks`) fails if a number, icon or mark leaves its day or touches another, from 320 to 1280 px, in light and dark.

## Gotchas

- The built page has only a placeholder: results and dates are the device's.
- Two marks can be the same color; tell them apart by `data-result`.
