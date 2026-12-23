# Playing a puzzle

Select four tiles, press `Enviar`. The four tiles bounce one after another, then the result shows. A correct group slides into the first open row of the grid (each tile swaps places with the tile it displaces, so the rest of the board stays put), its four tiles fade into the colored bar as the bar grows in, and the grid shrinks. A wrong guess shakes the four tiles, which stay selected, and one mistake dot pops out; three of four right shows `¡Casi!`; a repeated guess shows `Ya lo intentaste` and costs nothing. The player clears a kept selection by tapping tiles off or with `Deseleccionar todo`.

## Sub-features

- Selection cap of four tiles; a tile pops slightly when it becomes selected. `Deseleccionar todo`.
- `Mezclar` slides the tiles to their new places (FLIP with transforms); the selection and the solved bars stay where they are.
- Tiles and the three controls are locked from `Enviar` until the result has played out: about 0.6 s for a wrong guess, 1.3 s for a solve (`MOTION` in `src/components/motion.ts`).
- Loss: the remaining groups collapse one by one, easiest first, with the same slide and merge, then the end screen opens. No confetti.
- `prefers-reduced-motion`: no bounce, slide, shake, merge, press scale or confetti; bars appear in place and spent dots vanish without a transition.

## How to get to it (user POV)

Any puzzle page: `/conexiones/rompecabezas/<id>` or via the archive. The smoke script uses the first playable puzzle, and the second one for the loss and the reduced-motion run.

## Driving it with Playwright

Click tiles by accessible name (`getByRole("button", { name: "<Word>", exact: true })` inside `getByLabel("Tablero")`), then `getByRole("button", { name: "Enviar" }).click()`. The selection is `board.getByRole("button", { pressed: true })`. After a solve, assert the category text appears, the tile count drops to 12, and the bar (`board.locator("> div").first()`) has its box at the board's top, above `tiles.first()`; `tiles.allTextContents()` shows the displaced words in the solved words' old places. For one-away, submit three words of one group plus one outsider, wait for `getByText("¡Casi!")`, then assert the four tiles still have `aria-pressed="true"`; mistakes read from `getByLabel("3 de 4")`.

To photograph a move or a shake: `page.clock.install()` before the first navigation, `page.clock.pauseAt(<future time>)` before `Enviar`, `page.clock.runFor(BOUNCE_TOTAL_MS + 10)` so the result lands, then pause `document.getAnimations()` at the wanted `currentTime` (moves carry `animation.id === "flip"`; the shake, the toast pop and the dot transition are the other running animations). `finish()` them and `page.clock.resume()` to go on. A context with `reducedMotion: "reduce"` must produce no `flip` animation and no `CSSAnimation` during a solve.

## Gotchas

- Tiles render uppercase with CSS; accessible names and `allTextContents()` keep the stored case, `innerText` is uppercase.
- Toasts disappear after 1.8 s; wait for them right after submitting.
- A wrong guess keeps its tiles selected, so the next guess must start with `Deseleccionar todo` (or tap the tiles off): clicking a selected tile deselects it, and the cap of four silently ignores extra taps, which turns the next `Enviar` into a repeat.
- Buttons are disabled once the game is over and while a guess plays out; Playwright's auto-wait covers the latter.
- Each `page.clock.pauseAt` target must be later than the fake clock, which keeps the time earlier captures skipped: jump further ahead each time.
