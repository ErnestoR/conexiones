# End screen and share

After a win or loss a dialog shows a title, the puzzle number with its tier meter (see [difficulty.md](./difficulty.md)) and its theme, if it has one ([themes.md](./themes.md)), the result grid (one row of flat colored squares per guess, in the solved bars' colors), stats (played, won, streak, best streak), `Compartir`, and every group with its explanation. On a win, a confetti burst plays over the board first; the dialog opens about 1.1 s later and the confetti keeps falling over it for another second or so. A loss has no confetti: the four groups stay in sight for 20 s (`LOSS_END_SCREEN_MS`) after the last one is revealed, and then the dialog opens by itself. `Ver resultado`, under the controls from the moment of the loss, opens it at once. Opening an already finished puzzle shows the dialog at once, without confetti. The win sound starts with the confetti and its switch sits in the dialog's top right corner (see [win-sound.md](./win-sound.md)).

## Sub-features

- Title varies with mistakes: `¡Perfecto!`, `¡Excelente!`, `¡Muy bien!`, `¡Uf, por poco!`, or `La próxima vez será` on a loss.
- The result grid is an `Intentos` list; each row carries the text `Intento n: amarillo, verde, azul, morado` for screen readers.
- `Compartir` uses the Web Share API (no toast on success, nor when the player closes the share window), falling back to the clipboard with the toast `Resultado copiado` when there is no such window or it fails. Only when the clipboard fails too, the toast is `No se pudo compartir`. Only the shared text uses the emoji squares (🟨🟩🟦🟪): `Conexiones #id`, `Dificultad: <fácil|media|difícil>`, `Pistas usadas: <n>` when tips were used, one emoji row per guess, the site URL. The dialog has the same `Pistas usadas: <n>` line under the result grid. Neither says which tips or about what.
- `Ver tablero` or `Escape` (on Android, also the back button) closes the dialog and leaves the focus on `Ver resultado`, which reopens it. The dialog is modal, and starts with the focus on its title. Pressed during the reveal after a loss, it also puts every group in its bar.
- After a loss the dialog opens by itself at most once, and not at all if the player opened it first, changed puzzle, left the page or the app, or has the [tutorial](./tutorial.md) open. While the [menu](./menu.md) or its question is open the wait stops, and when they close it starts again from 0; after a win the dialog opens as soon as they close (`menuOverEndJourney`, `pnpm smoke menu`). When `Ver resultado` appears, at the loss or after `Ver tablero`, the page scrolls only as far as it takes to show it, in one step under reduced motion, and the four groups stay in view from 320 x 568 up. The focus stays on `Enviar` until the dialog opens and takes it, and the page does not move again. A reload opens a finished puzzle: the dialog is there at once.
- A loss is counted and saved at the moment of the last guess, and a `status` for screen readers says `Fin de la partida: …` then.
- `Archivo` links to the archive. The explanations are the list `Explicación de los grupos`.
- Stats count every finished puzzle; streaks move only with the puzzles of the day, by days (see [daily-puzzle.md](./daily-puzzle.md)).
- Under `prefers-reduced-motion` there is no confetti; a win opens the dialog as soon as the last bar is in place, a loss still reveals the bars 350 ms apart first, and then waits the same 20 s.

## How to get to it (user POV)

Finish any puzzle.

## Driving it with Playwright

The dialog is as large as the screen, and its first child (`> div`) is the panel.

Solve all four groups of the first playable puzzle. The confetti mounts a `[data-confetti]` element before the dialog exists. To photograph it, install `page.clock` before navigating, pause it before the winning `Enviar`, `runFor(BOUNCE_TOTAL_MS + MOTION.move + MOTION.merge + 10)` so the bar lands, wait for `[data-confetti]`, then `runFor(450)` to draw a few frames; the dialog's 1.1 s timer has not fired yet. Then `getByRole("dialog")`; read `getByRole("list", { name: "Intentos" }).getByRole("listitem").allTextContents()` and compare with the expected rows (one per guess, in guess order); `dialog.innerText()` must contain no emoji. Explanations are plain text in the dialog (`getByRole("dialog").getByText(group.explanation, { exact: true })`). For the shared text, create the context with `permissions: ["clipboard-read", "clipboard-write"]`, click `Compartir`, wait for `Resultado copiado` and read `navigator.clipboard.readText()`.

For a loss, `lose()` in `scripts/smoke/shared/game.ts` saves three wrong guesses, plays the fourth and leaves the clock paused at that moment; `reveal()` runs to the last bar. Move the clock with `page.clock.runFor`, after `settle(page)`: the 20 s start in a React effect, and a paused clock that moves on before it runs starts them late.

## Gotchas

- Headless Chromium has no Web Share API, so `Compartir` takes the clipboard path; without the clipboard permissions the toast is `No se pudo compartir`.
- With motion, the dialog opens about 2.4 s after the winning `Enviar` (bounce, slide, merge, then the confetti lead). Playwright's default 30 s wait covers it.
