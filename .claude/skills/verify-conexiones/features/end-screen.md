# End screen and share

After a win or loss a dialog shows a title, the puzzle number with its tier meter (see [difficulty.md](./difficulty.md)) and its theme, if it has one ([themes.md](./themes.md)), the result grid (one row of flat colored squares per guess, in the solved bars' colors), stats (played, won, streak, best streak), `Compartir`, and every group with its explanation. On a win, a confetti burst plays over the board first; the dialog opens about 1.1 s later and the confetti keeps falling over it for another second or so. A loss opens the dialog about 0.65 s after the last revealed group, with no confetti. Opening an already finished puzzle shows the dialog at once, without confetti. The win sound starts with the confetti and its switch sits in the dialog's top right corner (see [win-sound.md](./win-sound.md)).

## Sub-features

- Title varies with mistakes: `¡Perfecto!`, `¡Excelente!`, `¡Muy bien!`, `¡Uf, por poco!`, or `La próxima vez será` on a loss.
- The result grid is an `Intentos` list; each row carries the text `Intento n: amarillo, verde, azul, morado` for screen readers.
- `Compartir` uses the Web Share API (no toast on success, `No se pudo compartir` when the share sheet is cancelled), falling back to the clipboard with the toast `Resultado copiado`. Only the shared text uses the emoji squares (🟨🟩🟦🟪): `Conexiones #id`, `Dificultad: <fácil|media|difícil>`, `Pistas usadas: <n>` when tips were used, one emoji row per guess, the site URL. The dialog has the same `Pistas usadas: <n>` line under the result grid. Neither says which tips or about what.
- `Ver tablero` closes the dialog; `Ver resultado` reopens it. `Archivo` links to the archive. The explanations are the list `Explicación de los grupos`.
- Stats count every finished puzzle; streaks move only with the puzzles of the day, by days (see [daily-puzzle.md](./daily-puzzle.md)).
- Under `prefers-reduced-motion` there is no confetti; a win opens the dialog as soon as the last bar is in place, a loss still reveals the bars 350 ms apart first.

## How to get to it (user POV)

Finish any puzzle.

## Driving it with Playwright

Solve all four groups of the first playable puzzle. The confetti mounts a `[data-confetti]` element before the dialog exists. To photograph it, install `page.clock` before navigating, pause it before the winning `Enviar`, `runFor(BOUNCE_TOTAL_MS + MOTION.move + MOTION.merge + 10)` so the bar lands, wait for `[data-confetti]`, then `runFor(450)` to draw a few frames; the dialog's 1.1 s timer has not fired yet. Then `getByRole("dialog")`; read `getByRole("list", { name: "Intentos" }).getByRole("listitem").allTextContents()` and compare with the expected rows (one per guess, in guess order); `dialog.innerText()` must contain no emoji. Explanations are plain text in the dialog (`getByRole("dialog").getByText(group.explanation, { exact: true })`). For the shared text, create the context with `permissions: ["clipboard-read", "clipboard-write"]`, click `Compartir`, wait for `Resultado copiado` and read `navigator.clipboard.readText()`.

## Gotchas

- Headless Chromium has no Web Share API, so `Compartir` takes the clipboard path; without the clipboard permissions the toast is `No se pudo compartir`.
- With motion, the dialog opens about 2.4 s after the winning `Enviar` (bounce, slide, merge, then the confetti lead). Playwright's default 30 s wait covers it.
