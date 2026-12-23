# End screen and share

After a win or loss a dialog shows a title, the puzzle number, the emoji grid of guesses (🟨🟩🟦🟪 per word), stats (played, won, streak, best streak), `Compartir`, and every group with its explanation.

## Sub-features

- Title varies with mistakes: `¡Perfecto!`, `¡Excelente!`, `¡Muy bien!`, `¡Uf, por poco!`, or `La próxima vez será` on a loss.
- `Compartir` uses the Web Share API, falling back to the clipboard with the toast `Resultado copiado`.
- `Ver tablero` closes the dialog; `Ver resultado` reopens it.

## How to get to it (user POV)

Finish any puzzle.

## Driving it with Playwright

Solve all four groups of the first playable puzzle, then `getByRole("dialog")`; read `locator("pre").innerText()` and compare with the expected rows (one row per guess, in guess order). Explanations are plain text in the dialog (`getByRole("dialog").getByText(group.explanation, { exact: true })`).

## Gotchas

- Headless Chromium has no Web Share API, so `Compartir` takes the clipboard path; clipboard access may need a permission grant in the browser context.
- The dialog opens 1.2 s after the winning guess.
