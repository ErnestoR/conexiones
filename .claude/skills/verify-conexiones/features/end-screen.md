# End screen and share

After a win or loss a dialog shows a title, the puzzle number, the result grid (one row of flat colored squares per guess, in the solved bars' colors), stats (played, won, streak, best streak), `Compartir`, and every group with its explanation. On a win, a confetti burst plays over the board first; the dialog opens about 1.1 s later. A loss opens the dialog after the remaining groups have been revealed, with no confetti.

## Sub-features

- Title varies with mistakes: `¡Perfecto!`, `¡Excelente!`, `¡Muy bien!`, `¡Uf, por poco!`, or `La próxima vez será` on a loss.
- The result grid is an `Intentos` list; each row carries the text `Intento n: amarillo, verde, azul, morado` for screen readers.
- `Compartir` uses the Web Share API, falling back to the clipboard with the toast `Resultado copiado`. Only the shared text uses the emoji squares (🟨🟩🟦🟪): `Conexiones #id`, one emoji row per guess, the site URL.
- `Ver tablero` closes the dialog; `Ver resultado` reopens it.
- Under `prefers-reduced-motion` there is no confetti and the dialog opens as soon as the last bar is in place.

## How to get to it (user POV)

Finish any puzzle.

## Driving it with Playwright

Solve all four groups of the first playable puzzle. The confetti mounts a `[data-confetti]` element before the dialog exists; with `page.clock` paused after the last collapse, `page.clock.runFor(450)` draws a few frames for a screenshot. Then `getByRole("dialog")`; read `getByRole("list", { name: "Intentos" }).getByRole("listitem").allTextContents()` and compare with the expected rows (one per guess, in guess order); `dialog.innerText()` must contain no emoji. Explanations are plain text in the dialog (`getByRole("dialog").getByText(group.explanation, { exact: true })`). For the shared text, create the context with `permissions: ["clipboard-read", "clipboard-write"]`, click `Compartir`, wait for `Resultado copiado` and read `navigator.clipboard.readText()`.

## Gotchas

- Headless Chromium has no Web Share API, so `Compartir` takes the clipboard path; without the clipboard permissions the toast is `No se pudo compartir`.
- With motion, the dialog opens about 2.4 s after the winning `Enviar` (bounce, slide, merge, then the confetti lead). Playwright's default 30 s wait covers it.
