# 22. The calendar is a grid with one stop of `Tab`

2026-12-29 · [PR #57](https://github.com/ErnestoR/conexiones/pull/57)

## Decision

The results calendar, in the archive and in the kids section, is WAI-ARIA's date grid, unlike [the board](./0019-the-board-is-buttons-and-no-press-drops-the-focus.md), where every tile is a stop.

- Its days are one stop of `Tab`: the last one that had the focus, or today, or the first that opens. The arrows, `Home`, `End`, `Page Up` and `Page Down` go from there, on into the months beside.
- The month changer is the row above the days, as the buttons are the row below the board: up from the first days leads to it, and down leads back. WAI-ARIA's grid would go up into the month before.
- A day that opens nothing, locked or empty, can have the focus, is `aria-disabled`, and says why.
- Enter does what a click does. A day with several puzzles still has one link, to the first one left to play.

## Why

- A month was up to 31 stops before the list under it, and the board's reason against a grid is weaker here: people know a calendar with arrows, and a screen reader reads its rows and columns.
- Leaving out the days that do not open makes the arrows jump, more so in a month that has just begun.
- Links for each puzzle of a day would not fit in it at 320 px. The day switch of the page that opens, and the list under the calendar, have them all.
- The owner asked for the arrows to reach the month changer the way they reach the buttons of the game.
- Safari's `Tab` skips links, but not an element with a `tabindex` of its own: the calendar is reached there without `Option`.

## What would change our mind

- Players with a screen reader who cannot get into the days, or do not notice that a locked one is a day like the others.
