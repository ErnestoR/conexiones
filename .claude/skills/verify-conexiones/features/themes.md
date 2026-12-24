# Themes and event puzzles

A puzzle can have a theme (`theme` in `puzzles/NNN.json`, an id of `src/data/themes.json`: `navidad`, `ano-nuevo`, `dia-de-reyes`). Players see it before they start: a flat icon in the theme's color (in dark mode, a pale icon on a small disc of that color), and a faint wash of that color on its archive row, with a thin ribbon across two corners when the theme has `ribbon` (Navidad). An event puzzle also has a `date` and is the daily puzzle on that day.

## Sub-features

- Theme mark: an inline SVG (`src/components/ThemeMark.tsx`, outlines in `src/data/theme-icons.json`) named `Tema: <nombre>`, also its tooltip. It comes after the tier meter or the pictogram icon, never instead of it.
- Puzzle page and end screen: the icon with the theme's name beside it. No tint.
- Archive row: the icon alone, the wash and the ribbon. The row's number, meter, `Hoy` and status stay as on any row; the page still loads no font.
- Event day: on its `date`, in the player's local time, `/conexiones/` and the archive's `Hoy` show the event puzzle. The regular puzzle of that day loses its turn; every other day follows the rotation.
- A themed puzzle without a `date` is in the archive and has its page, but is never the daily puzzle. No themed puzzle is in `puzzles/rotation.json`.
- The shared text does not mention the theme.

## How to get to it (user POV)

Open `Archivo` and look for the tinted row. On the event's date, open `/conexiones/`.

## Driving it with Playwright

- Mark: `getByRole("img", { name: "Tema: Navidad", exact: true })`, scoped to the page, the dialog or a row; `data-theme` holds the id. Its `innerText()` is the name in the header and the dialog, empty in a row. `expectTheme` in `scripts/smoke.ts` asserts all of it, and that a puzzle without a theme has no mark.
- Event day: pin the date with `page.clock.setFixedTime` and expect `todayId(day)`, which is `dailyPuzzleId(rotation, eventDays(playable), day)`. `dailyRotationJourney` checks the day before, the day and the day after every event.
- Time zones: `eventTimeZoneJourney` opens contexts with other `timezoneId`s at one instant and expects the event only where the date has begun.
- Contrast: `src/components/contrast.test.ts` holds every theme's icon, and every mark on its tinted row, to 3:1 in both modes, themed puzzle or not.
- Look: `themeJourneys` writes `archive-themes.png` and `theme-<id>.png` (the header alone, no words), each with a `-dark` twin. Read them: how quiet the tint is cannot be asserted.
- Layout: `archiveLayoutJourney` includes one row per theme and kind of mark, in every status, with and without `Hoy`, in light and dark mode: the disc makes a dark row wider.

## Gotchas

- With no themed puzzle in `puzzles/` the journeys print a `·` line and prove nothing. To exercise them, copy the repo outside the worktree, add puzzles with a `theme` (and a `date`) numbered after the highest, and run `pnpm validate:puzzles`, `pnpm build` and `pnpm smoke` there. Never commit those puzzles.
- The mark in an archive row makes its accessible name run on (`Rompecabezas #9Dificultad: mediaTema: NavidadHoy …`); keep the `(?!\d)` pattern.
- After changing an icon in `themes.json`, run `pnpm build:theme-icons`; a unit test compares the outlines with the installed font.
