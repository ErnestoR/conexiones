# Playing a puzzle

Select four tiles, press `Enviar`. Correct groups collapse into a colored bar and the grid shrinks. Wrong guesses cost one of four mistakes; three of four right shows `¡Casi!`; a repeated guess shows `Ya lo intentaste` and costs nothing.

## Sub-features

- Selection cap of four tiles, `Deseleccionar todo`, `Mezclar`.
- Shake animation on a wrong guess, pop on a solved bar.
- Loss: remaining groups are revealed one by one, then the end screen opens.

## How to get to it (user POV)

Any puzzle page: `/conexiones/rompecabezas/<id>` or via the archive. The smoke script uses the first playable puzzle.

## Driving it with Playwright

Click tiles by accessible name (`getByRole("button", { name: "<Word>", exact: true })` inside `getByLabel("Tablero")`), then `getByRole("button", { name: "Enviar" }).click()`. Assert the category text appears (`getByText(group.category, { exact: true })`) and the tile count drops to 12. For one-away, submit three words of one group plus one outsider and wait for `getByText("¡Casi!")`; mistakes read from `getByLabel("3 de 4")`.

## Gotchas

- Tiles render uppercase with CSS; accessible names keep the stored case.
- Toasts disappear after 1.8 s; wait for them right after submitting.
- Buttons are disabled once the game is over, so finish assertions before the end screen opens or dismiss it with `Ver tablero`.
