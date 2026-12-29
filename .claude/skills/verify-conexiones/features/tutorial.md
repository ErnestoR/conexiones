# Tutorial

A demonstration that plays itself on an invented board: four groups of different kinds, `Mezclar`, `¡Casi!`, the three tips, the calendar and the kids section. Why it is one: [record 18](../../../../docs/adr/0018-the-tutorial-is-a-demo-that-plays-itself.md).

## Sub-features

- It opens by itself over the first puzzle that somebody opens in a section, once, if no save there has a guess or a tip. The ordinary game and the kids section each have their own (`conexiones:tutorial`, `conexiones:tutorial:kids`).
- `¿Cómo se juega?`, under the board, opens it at any time. The board behind keeps its order, its selection and its save.
- Header: `Reglas` (all the rules in writing, and how to install the game; `Demostración` goes back) and `Saltar`, or `Cerrar` when the player asked for it. `Escape` closes too.
- Footer: `Anterior`, `Pausar` or `Reproducir`, `Siguiente`; at the end `Ver otra vez` and `Empezar a jugar` (`Volver al juego`).
- Four demos (`src/data/demos.ts`): words or pictures, as the open puzzle has, in each section. The kids ones have no wordplay, no colors by difficulty and no scene about the kids section, and their calendar is the one of `Días`.
- `¡Casi!` shows under the buttons, over nothing; then the demo takes the wrong tile out, and the three that were right stay taken for the tips.
- In little room (`short:` and `narrow:` in `src/styles.css`, which grow with the letters) the tiles are lower, the calendar shows three weeks, the title of the dialog hides and the pause button is only its icon.
- It waits for `Siguiente` when it was opened with a key or as soon as `Tab` is pressed. Under reduced motion each scene shows only how it ends, and there is nothing to pause.
- It stops while the page is hidden or the rules are open.

## How to get to it (user POV)

Open the site in a private window, or tap `¿Cómo se juega?`.

## Driving it with Playwright

- `pnpm smoke tutorial`. Every other part marks both tutorials as seen before a page loads (`browser.newContext`); `newVisitor(options)` is a browser that has seen none.
- `tutorial(page)` is the dialog, `tutorialButton(page, name)` one of its own buttons, `tutorialState(page)` the scene (`data-scene`), what is said, the tiles and the mistakes left. The demo's board is a second `Tablero` in the page while it is open: scope your locators to one of the two.
- With `page.clock.install` and `runFor`, a minute takes no time. `src/components/tutorialScenes.test.ts` has the exact length and the reading time of each sentence: at most 90 s for the ordinary demos and 100 s for the kids ones, with time for every word (`countWords`) at 180 or 110 a minute once the board stops.
- `tutorialLayoutJourney` goes from 320 × 480 up, also with letters at 130% and 200% (`letters`, the root's `font-size`), and writes `tutorial-<ordinary|kids>-<words|pictures>-<size>-<n>-<scene>.png`: invented boards, safe to share.

## Gotchas

- The stage is `inert`, which Playwright does not know: `getByRole` finds the buttons in it. Use `exact: true` (`Siguiente` is also in `Mes siguiente`).
- Closing a `<dialog>` tells the page a frame later: wait until `dialog` is gone (`untilTutorialCloses`), not only hidden.
- The stage is drawn smaller with a CSS transform when there is no room, so sizes measured in it are not the game's.
- Change the size of the window and the tiles slide from where they were the next time that the board changes, as in the game: measure on a page that opened at that size.
- When `demos.test.ts` says that a group of a real puzzle is like one of a demo, change the demo.
