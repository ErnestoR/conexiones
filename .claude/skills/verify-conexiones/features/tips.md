# Tips

A game has three tips, given one at a time with `Pista`, each stronger than the one before:

1. The clue: one written sentence that points toward a group without naming it.
2. The pair: two tiles of the group are marked with a dashed line and a light bulb. The text says `Las dos palabras marcadas van juntas.` (`Los dos pictogramas marcados van juntos.`).
3. The category: `Busca el grupo «…».`

## Sub-features

- Each tip is about the easiest group not solved when it is asked for (yellow, green, blue, purple). The three can be about one group or about several: a clue for yellow, and after solving it, a pair of green.
- The tips stay in a panel below the controls until their group is solved, then leave together with the marks. Solving another group leaves them there.
- `Pista · 3` counts down and is off at 0, while a guess plays out, and once the game ends. A second tap within 600 ms (`TIP_GUARD_MS`) is ignored, so a double tap costs one tip, also when the page froze in between: `afterDoubleTap` in `src/components/doubleTap.ts` counts ticks, not the clock. Until then the other buttons under the board do nothing either: with large letters the page scrolls to the tip and can bring `Enviar` under the finger.
- Tips cost no mistake and select nothing. A marked tile that is selected keeps its mark.
- The pair is the same for every player: the group's first two words that no decoy holds together (`tipPair` in `src/game/tips.ts`).
- Used tips are saved with the game. Restored ones are shown but not announced.
- The end screen and the shared text say `Pistas usadas: <n>`, only when there were any.
- The panel is a polite live region. The pair's text names the two entries for screen readers only, and both tiles point to it with `aria-describedby`.
- Under `prefers-reduced-motion` a tip appears without its pop and the page jumps to it instead of scrolling smoothly.

## How to get to it (user POV)

Any puzzle page, `Pista` under the board, first of the four controls. The [tutorial](./tutorial.md) shows the three.

## Driving it with Playwright

The button is `getByRole("button", { name: /^Pista,/ })`: `Pista, quedan 3`, `Pista, queda 1`, `Pista, no quedan`. Keep the comma, because a word can start with "pista". The tips in sight are the `listitem`s of `getByRole("list", { name: "Pistas" })`, and a marked tile holds `[data-tip-mark]`.

`expectTips(page, left, texts)` in `scripts/smoke/shared/game.ts` asserts the button's face, name and state, and the texts in sight; `expectPair` that exactly the pair is marked and described. The journeys are the part `pnpm smoke tips`:

- `tipsJourney`: three tips on one group, by double tap, Enter and Space; no mistake, no button moves; reload; `En curso` in the archive; the group solved; `Pistas usadas: 3`.
- `frozenTipJourney`: a second tap or key that waited for a frozen page (`page.clock.fastForward`) costs no tip.
- `tipThenButtonJourney`: with text at 175 and 200%, the second tap of a double tap lands on `Deseleccionar todo` or `Enviar` and does nothing; 600 ms after the tip a tap or a key does.
- `tipsAcrossGroupsJourney`: one tip per group, on a pictogram puzzle in dark mode.
- `oldSaveTipJourney`: a save without `tips` goes on with its mistakes, on a themed puzzle, without motion; one tip and a loss.
- `tipLayoutJourney`: at 320, 360, 390 and 640 px in light and dark, and with text up to 200% on the two smallest, buttons whole, 40 px tall and 8 px apart, no sideways scroll; marks on the right edge, the new tip scrolled into view at 320 × 568.

`takeTip(page)` asks for a tip and waits `GUARD_OVER_MS`, a little longer than `TIP_GUARD_MS`: before that, no button under the board does anything. To open a board with tips given, seed `tips` in the save: `["yellow", "yellow"]` shows the clue and the pair of yellow.

## Gotchas

- The texts are spoilers of puzzles that people play. Assert on them, but do not print them or put them in a report: for screenshots use an invented board.
- `Mezclar` moves the marks with their tiles, so read a marked tile's `data-word` instead of its position.
- `wordFitJourney` keeps words clear of the bulb with the center and radius that `tipLayoutJourney` measures; change them together.
