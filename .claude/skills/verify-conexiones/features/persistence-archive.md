# Persistence and archive

Progress per puzzle (tile order, guesses, the tips used, and whether the finished game was counted in the stats) and overall stats live in localStorage under `conexiones:*`, next to the settings of the [menu](./menu.md), which also has the button that erases it all. Solving a group and `Mezclar` both change the saved order; the selection is not saved. A finished puzzle reopens with its end screen; an invalid save, or one made on another puzzle that had the same number (`generate --replace-all`), is ignored whole: the puzzle starts fresh and its result counts. The archive starts with a [results calendar](./calendar.md); under it, it lists the puzzles of that month that have opened, by day from the newest, each day under a small title (`Jueves 24 de diciembre`) and in the order easy, medium, hard, pictogram. A row has the puzzle's tier meter (the `Pictogramas` icon on a pictogram puzzle) and its status: `Sin jugar` (also after only shuffling), `En curso` (from the first guess or tip), `Resuelto`, `Fallido`. Today's title has a `Hoy` badge, and a tint surrounds its title and rows. `Aleatorio` opens an unplayed puzzle, or any puzzle once all are played, of every month. The filter above the list is described in [difficulty.md](./difficulty.md); `Aleatorio` picks within it.

The archive opens with today's block in sight, scrolled only as far as that needs: not at all when it fits under the calendar, and when a puzzle [shrinks into its day](./page-changes.md), no further than that day stays in sight. A tap on `Archivo` inside the archive opens it again. A change of month or filter scrolls nothing, and back, forward and a reload find it where the player left it. In another month, or with today's puzzles filtered out, it opens at the top.

**Keys.** Down from the calendar's last week goes to the filter in use, and down from there into the list; up from the first puzzle goes back the same way, to the column of the calendar's day. Left and right go along `Aleatorio` and the filters. The list is one stop of `Tab`, on the last puzzle that had the focus or the first, which is today's; in Safari too, without `Option`. Up and down go by a puzzle, `Page Up` and `Page Down` to the first one of the day above or below, `Home` and `End` to the ends of the list. `Enter` opens it, and the way back leads to its row. A row that goes away with the focus on it, by the browser's back button or at midnight on the last day of a month, passes it to the first puzzle or, without any, to the filter. A click on a filter gives it the focus, without the ring. `Reintentar` is a stop of `Tab` only; once the results are here, the focus goes back to the list, or to the title after a tap. The logic is `src/components/archiveKeys.ts`; why it is so, [record 25](../../../../docs/adr/0025-the-archives-list-is-one-stop-of-tab.md). The kids section has no list.

A row is one line: number, meter or icon, the theme's icon on a themed puzzle (tinted row, see [themes.md](./themes.md)), and the status at the right edge. No text in it ever breaks. When the row is too narrow (themed puzzles and some three-digit numbers at 320 px) the status drops, whole, to a second line, still at the right edge. A puzzle that was played keeps room for the widest status, `✅ Resuelto`, also while it says `Por cargar`, so its row is as tall before the month's results are here as after.

## How to get to it (user POV)

Play a few moves, reload the page. Open `Archivo` in the header.

## Driving it with Playwright

After a solve on a puzzle page, `page.reload()` and assert the solved bar, the tile count and the mistakes again. Then go to `archiveOf(puzzle)` (`/conexiones/archivo?mes=<its month>`) and wait for `getByRole("link", { name: /^Rompecabezas #<id>(?!\d)/ }).getByText("En curso")`. The list is `archiveList(page)`, the region `Rompecabezas abiertos`; `expectArchiveDays` compares all of it, titles, tint and numbers in order, with what a month should list.

`archiveOpeningJourney` (`pnpm smoke days`) opens the archive from its link, its address and the shell, on two phones and a tall screen, and records every place where the page is painted: one means no jump and no animation. Then it filters, changes the month, comes back from a puzzle and reloads, and nothing may move, and taps `Archivo` after a change of filter or month, which goes to today again. `monthWithoutPuzzlesJourney` opens it on the first day of a month without puzzles.

`archiveKeysJourney` (`pnpm smoke a11y`) goes through it with the keys at 320 px, in Chromium and in WebKit, with results that come late or not at all, a filter that hides the focused puzzle, another tab that erases the progress, and midnight. It saves `archive-focus-light.png` and `archive-focus-dark.png`, with invented puzzles only.

The layout is proven by `archiveLayoutJourney` in `scripts/smoke.ts`: it seeds every status, makes one puzzle of each kind and theme today's, repeats with the numbers rewritten to `#888` and the titles to the longest day, and from 320 to 1280 px fails if a part breaks over two lines, leaves its row, runs into another part, a day's title touches the rows or is as large as the page's other headings, or the page scrolls sideways. The same check fails if a filter chip breaks its text, is cut, leaves the filter row, touches another chip or is under 40 px tall.

A save is matched to its puzzle by the 16 words, so new clue text never resets it. One made before tips existed has no `tips` and loads with none used (`oldSaveTipJourney`); a broken `tips` value costs only the tips.

`replacedPuzzleJourney` seeds another puzzle's finished save under the first puzzle's number and expects `Sin jugar`, a full board, and `Jugados` 1 after a win.

## Gotchas

- Without the service worker, Pages redirects `/archivo` to `/archivo/` on a reload, which makes a new entry in the history: the archive opens again, on today. With the worker, or with `?spa`, a reload keeps the place. The browser reports a scroll one frame late, so wait before reloading.
- The prerendered page has only a placeholder; the calendar, the filters and the list are client-only, so wait for them rather than asserting immediately.
- A puzzle people played before it got a later date is locked again: the list leaves it out and the calendar says `Bloqueado`, but its save stays and shows when it opens.
- A fresh browser context has empty storage; the smoke script relies on the same page across steps.
- A row's accessible name runs the puzzle number, the meter's `Dificultad: …` label (or `Pictogramas`) and the theme's `Tema: …` together without reliable spaces, so it reads like `Rompecabezas #1Dificultad: difícil…`. End the name pattern with `(?!\d)`, never with `\s` or `$`.
