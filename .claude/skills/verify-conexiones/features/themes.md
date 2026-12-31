# Themes

A puzzle can have a theme (`theme` in `puzzles/NNN.json`, an id of `src/data/themes.json`: `navidad`, `ano-nuevo`, `dia-de-reyes`). Players see it before they start: a flat icon in the theme's color (in dark mode, a pale icon on a small disc of that color), and a faint wash of that color on its archive row, with a thin ribbon across two corners when the theme has `ribbon` (Navidad). The days kept for a theme (`days` in `themes.json`) show its icon in the [calendar](./calendar.md).

## Sub-features

- Theme mark: an inline SVG (`src/components/ThemeMark.tsx`, outlines in `src/data/theme-icons.json`) named `Tema: <nombre>`, also its tooltip. It comes after the tier meter or the pictogram icon, never instead of it.
- Puzzle page and end screen: the icon with the theme's name beside it. No tint.
- Archive row: the icon alone, the wash and the ribbon. The row's number, meter and status stay as on any row, also inside the tint of today's block; the page still loads no font.
- A themed puzzle opens on its `date` like any other (see [daily-puzzle.md](./daily-puzzle.md)); until then its page shows the icon and the name, and nothing else.
- The shared text does not mention the theme.

## How to get to it (user POV)

Open `Archivo` and look for the tinted row, or for the icon in the calendar.

## Driving it with Playwright

- Mark: `getByRole("img", { name: "Tema: Navidad", exact: true })`, scoped to the page, the dialog or a row; `data-theme` holds the id. Its `innerText()` is the name in the header and the dialog, empty in a row. `expectTheme` in `scripts/smoke/shared/calendar-and-archive.ts` asserts all of it, and that a puzzle without a theme has no mark.
- Contrast: `src/components/contrast.test.ts` holds every theme's icon, and every mark on its tinted row, to 3:1 in both modes, themed puzzle or not.
- Look: `themeJourneys` writes `archive-themes.png` and `theme-<id>.png` (the header alone, no words), each with a `-dark` twin. Read them: how quiet the tint is cannot be asserted.
- Layout: `archiveLayoutJourney` includes one row per theme and kind of mark, in every status, on a day with and without `Hoy`, in light and dark mode: the disc makes a dark row wider.

## Gotchas

- With no themed puzzle in `puzzles/` the journeys print a `·` line and prove nothing. To exercise them, copy the repo outside the worktree, add puzzles with a `theme` numbered after the highest, and run `pnpm validate:puzzles`, `pnpm build` and `pnpm smoke` there. Never commit those puzzles.
- The mark in an archive row makes its accessible name run on (`Rompecabezas #9Dificultad: mediaTema: Navidad…`); keep the `(?!\d)` pattern.
- After changing an icon in `themes.json`, run `pnpm build:theme-icons`; a unit test compares the outlines with the installed font.
