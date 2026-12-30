# Playing a puzzle

Select four tiles, press `Enviar`. The four tiles bounce one after another, then the result shows. A correct group slides into the first open row of the grid (each tile swaps places with the tile it displaces, so the rest of the board stays put), its four tiles fade into the colored bar as the bar grows in, and the grid shrinks. A wrong guess shakes the four tiles, which stay selected (except the fourth mistake, which clears them), and one mistake dot pops out; three of four right shows `¡Casi!`; a repeated guess shows `Ya lo intentaste` at once, with no bounce, no lock and no cost, and keeps the selection. The player clears a kept selection by tapping tiles off or with `Deseleccionar todo`.

## Sub-features

- Selection cap of four tiles; a tile pops slightly when it becomes selected. `Deseleccionar todo`.
- `Mezclar` slides the tiles to their new places (FLIP with transforms); the selection and the solved bars stay where they are.
- `Pista` helps a player who is stuck: see [tips.md](./tips.md).
- With the keyboard: the arrows, `Space` or `Enter`, and down to `Enviar` ([accessibility.md](./accessibility.md)).
- Tiles and the four controls are locked from `Enviar` until the result has played out: about 1 s for a wrong guess (bounce plus shake), 1.3 s for a solve, until the dialog opens for the winning solve, and for good after the losing guess (`MOTION` in `src/components/motion.ts`).
- Loss: the remaining groups collapse one by one, easiest first, with the same slide and merge, and stay in sight for 20 s before the end screen opens by itself ([end-screen.md](./end-screen.md)). No confetti.
- Every word fits its tile on one line from 320 px up; an entry of several words wraps at its spaces. Short words are 14 px (16 px from 640 px), a long one shrinks to fit (`--ems` on its span is its estimated width in em). Under 390 px a board of words takes 8 px more on each side and its gaps halve; a pictogram board does not.
- `prefers-reduced-motion`: no bounce, slide, shake, merge, press scale or confetti; bars appear in place and spent dots vanish without a transition. After a loss the remaining bars still appear one at a time, 350 ms apart.

## How to get to it (user POV)

Any puzzle page: `/conexiones/rompecabezas/<id>`, via the archive, or the daily puzzle at `/conexiones/` (the same game component). The smoke script uses the first playable puzzle, and the second one for the loss and the reduced-motion run.

## Driving it with Playwright

Click tiles by accessible name (`getByRole("button", { name: "<Word>", exact: true })` inside `getByLabel("Tablero")`), then `getByRole("button", { name: "Enviar" }).click()`. The selection is `board.getByRole("button", { pressed: true })`. After a solve, assert the category text appears, the tile count drops by four, and the bar (`board.locator("> div").first()` for the first solve, `.nth(n)` later: bars stack in solve order) has its box above `tiles.first()`; `tiles.allTextContents()` shows the displaced words in the solved words' old places. For one-away, submit three words of one group plus one outsider, wait for `getByText("¡Casi!")`, then assert the four tiles still have `aria-pressed="true"`; mistakes read from `getByLabel("3 de 4")`.

To photograph a move or a shake: `page.clock.install()` before the first navigation, `page.clock.pauseAt(<future time>)` before `Enviar`, `page.clock.runFor(BOUNCE_TOTAL_MS + 10)` so the result lands, then pause `document.getAnimations()` at the wanted `currentTime`. Only moves carry `animation.id === "flip"`; the shake, the toast pop, the dot transition, a bounce still finishing, and the merge and grow keyframes have none, so filter by id when a move is what you want. `finish()` them and `page.clock.resume()` to go on. A context with `reducedMotion: "reduce"` must produce no `flip` animation and no `CSSAnimation` during a solve.

The fit is proven by `wordFitJourney`, which opens every playable puzzle, unplayed and solved, at 320, 360, 390 and 640 px and fails if a word breaks or comes within 2 px of its tile's edge, or runs under the bulb that marks a tip's pair, or if a solved bar or the end screen cannot hold its text. It names a tile by position and length, never by its word. Playwright's WebKit draws the same San Francisco as an iPhone, for a second opinion.

## Gotchas

- Tiles render uppercase with CSS; accessible names and `allTextContents()` keep the stored case, `innerText` is uppercase.
- Toasts disappear after 1.8 s; wait for them right after submitting.
- A wrong guess keeps its tiles selected, so the next guess must start with `Deseleccionar todo` (or tap the tiles off): clicking a selected tile deselects it, and the cap of four silently ignores extra taps, which turns the next `Enviar` into a repeat.
- Buttons and tiles are `aria-disabled` once the game is over and while a guess plays out; Playwright's auto-wait covers the latter.
- Each `page.clock.pauseAt` target must be later than the fake clock, which keeps the time earlier captures skipped: jump further ahead each time.
