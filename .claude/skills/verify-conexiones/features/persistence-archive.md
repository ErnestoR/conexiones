# Persistence and archive

Progress per puzzle (tile order, guesses, the tips used, and whether the finished game was counted in the stats) and overall stats live in localStorage under `conexiones:*`, next to the sound switch (`conexiones:sound`, see [win-sound.md](./win-sound.md)). Solving a group and `Mezclar` both change the saved order; the selection is not saved. A finished puzzle reopens with its end screen; an invalid save, or one made on another puzzle that had the same number (`generate --replace-all`), is ignored whole: the puzzle starts fresh and its result counts. The archive starts with a [results calendar](./calendar.md); under it, it lists every puzzle that has opened, with its tier meter (the `Pictogramas` icon on a pictogram puzzle) and its status: `Sin jugar` (also after only shuffling), `En curso` (from the first guess or tip), `Resuelto`, `Fallido`, plus a `Hoy` badge on today's puzzles and an `Aleatorio` button that opens an unplayed puzzle, or any puzzle once all are played. The filter above the list is described in [difficulty.md](./difficulty.md); `Aleatorio` picks within it.

A row is one line: number, meter or icon, the theme's icon on a themed puzzle (tinted row, see [themes.md](./themes.md)), `Hoy`, and the status at the right edge. No text in it ever breaks. When the row is too narrow (today's puzzle and themed ones at 320 px, some three-digit numbers and today's themed puzzle up to 360 px) the status drops, whole, to a second line, still at the right edge.

## How to get to it (user POV)

Play a few moves, reload the page. Open `Archivo` in the header.

## Driving it with Playwright

After a solve on a puzzle page, `page.reload()` and assert the solved bar, the tile count and the mistakes again. Then `goto("/conexiones/archivo")` and wait for `getByRole("link", { name: /^Rompecabezas #<id>(?!\d)/ }).getByText("En curso")`. The list is `getByRole("list", { name: "Rompecabezas" })`.

The layout is proven by `archiveLayoutJourney` in `scripts/smoke.ts`: it seeds every status, makes one puzzle of each kind and theme today's, repeats with the numbers rewritten to `#888`, and at 320, 360 and 390 px fails if a part breaks over two lines, leaves its row, runs into another part, or the page scrolls sideways. The same check, also at 768 and 1280 px, fails if a filter chip breaks its text, is cut, leaves the filter row, touches another chip or is under 40 px tall.

A save is matched to its puzzle by the 16 words, so new clue text never resets it. One made before tips existed has no `tips` and loads with none used (`oldSaveTipJourney`); a broken `tips` value costs only the tips.

`replacedPuzzleJourney` seeds another puzzle's finished save under the first puzzle's number and expects `Sin jugar`, a full board, and `Jugados` 1 after a win.

## Gotchas

- The prerendered page has only a placeholder; the calendar, the filters and the list are client-only, so wait for them rather than asserting immediately.
- A puzzle people played before it got a later date is locked again: the list leaves it out and the calendar says `Bloqueado`, but its save stays and shows when it opens.
- A fresh browser context has empty storage; the smoke script relies on the same page across steps.
- A row's accessible name runs the puzzle number, the meter's `Dificultad: …` label (or `Pictogramas`), the theme's `Tema: …` and the `Hoy` badge together without reliable spaces, so it reads like `Rompecabezas #1Dificultad: difícilHoy …`. End the name pattern with `(?!\d)`, never with `\s` or `$`.
