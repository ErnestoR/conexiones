# Results calendar

The top of the archive is a month: for every day, its number, its theme's icon, and one mark per puzzle with how it went. Everything comes from the saves on the device (`progressOf` in `src/game/progress.ts`), and how a game went also needs [the puzzles of its month](./months.md).

## Sub-features

- Marks, each with a shape of its own: `Resuelto`, `Fallido`, `En curso`, `Sin jugar`, `Bloqueado`. The legend under the month names them.
- Each type has its place in a day: easy and medium above, pictogram and hard below. A missing one leaves its place empty.
- Every day of a theme shows the icon, also before it has a puzzle. An open themed day has the theme's tint.
- An open day is a link: today's goes to the home page, another one to its first unfinished puzzle. A locked day, or one without puzzles, is not: the keyboard can go there, and it says `Bloqueado hasta ese día: fácil, media` or `Sin rompecabezas`. The day's other puzzles are in the day switch of the page that opens, and in the list under the calendar.
- `Mes anterior` and `Mes siguiente` go from the first month with a puzzle to the last one or the current one, and [the days slide](./page-changes.md); it starts on the month of the latest open puzzle, so not on a new month that has none yet or, from the page of an older puzzle, on that one's month, where the [puzzle shrinks into its day](./page-changes.md). `?mes=2026-12` keeps the month that the player chose, also an empty one; a month that does not exist counts as none. The [list under it](./persistence-archive.md) shows the same month.
- At midnight the new day opens by itself, and keeps the focus if it had it, without scrolling the page.
- **Keys.** The days are one stop of `Tab`, on the last one that had the focus, today, or the first that opens; in Safari too, without `Option`. Left and right go by a day, on into the month beside. Up and down go by a week: up from the first days goes to the month changer, to the button nearer to that column that can be pressed, and down from there back to the same day or, in another month, to the first one of its column. Down from the last week goes to the filters of [the list](./persistence-archive.md); in the kids section there is nothing under it. `Home` and `End` go to the week's first and last day in sight, `Page Up` and `Page Down` to the same day of the month beside, or its last one. `Enter` opens a day, or presses a button, which keeps the focus, also on the first or last month: there it is `aria-disabled`, another `Enter` does nothing, and the arrows lead away from it. With the focus nowhere, the first left or right arrow goes to the days; up and down scroll the page. The logic is `src/game/calendar.ts` and `src/components/calendarKeys.ts`; why it is a grid, [record 22](../../../../docs/adr/0022-the-calendar-is-a-grid-with-one-stop-of-tab.md).

## How to get to it (user POV)

Open `Archivo` in the header.

## Driving it with Playwright

- A day: `calendarDay(page, "2026-12-24")` in `scripts/smoke/shared/calendar-and-archive.ts`; the `aria-label` of its `[data-date]`, the link of an open day or else the cell, reads `jueves 24 de diciembre, hoy. Tema: Navidad. Fácil: resuelto. …`. The month is `getByRole("grid", { name: "diciembre de 2026" })`, not a `table`.
- `calendarKeysJourney` (`pnpm smoke a11y`) goes through both calendars with the keys, in Chromium and in WebKit, and saves `calendar-focus-light.png` and `calendar-focus-dark.png`.
- `calendarJourney` (`pnpm smoke days`) seeds the four results, reads every day of every month from a day halfway through, and taps into a past day and today. `oldSavesJourney` starts from saves and stats made before puzzles had dates, one of them of a puzzle that is locked again, and wins today's: the streak goes on.
- `archiveLayoutJourney` (`pnpm smoke looks`) fails if a number, icon or mark leaves its day or touches another, from 320 to 1280 px, in light and dark.

## Gotchas

- The built page has only a placeholder: results and dates are the device's.
- Two marks can be the same color; tell them apart by `data-result`.
- Playwright does not click a locked or empty day, because it is `aria-disabled`: pass `force: true`.
