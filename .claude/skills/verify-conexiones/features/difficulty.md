# Difficulty tier

Every puzzle carries a tier, `easy`, `medium` or `hard`, stamped by the generator (`puzzles/NNN.json`, field `difficulty`). Players see it as a meter of three small vertical bars next to the puzzle number: one green bar for `fácil`, two yellow bars for `media`, three red bars for `difícil`, unlit bars hollow with a grey outline, so the lit ones can be counted without telling colors apart. The meter is named `Dificultad: fácil|media|difícil` for assistive tech and as a hover tooltip; on the puzzle page and the end screen the tier's name is also printed beside it, archive rows show the bars alone. A pictogram puzzle, always medium, shows the tongue-out icon named `Pictogramas` in the meter's place everywhere (see [pictograms.md](./pictograms.md)) and still lists under `Media`. The shared text has a `Dificultad: …` line after `Conexiones #id`.

## Sub-features

- Puzzle page: the meter sits on the heading's line, right of `Rompecabezas #id` (and of `Rompecabezas de hoy · #id`), outside the `h1`, so the heading's accessible name stays the puzzle number. When both do not fit (`Rompecabezas de hoy · #id` on a narrow phone) the meter moves, whole, to its own line below.
- End screen: the meter follows `Conexiones #id` in the dialog.
- Archive filter: a segmented control `Todos · Fácil · Media · Difícil · Pictogramas` above the list, buttons in a fieldset named `Filtrar rompecabezas`; exactly one has `aria-pressed="true"`. `Pictogramas`, with its icon, lists only the pictogram puzzles, which stay under `Media` and `Todos` too. The chips are 40 px tall and wrap to a second line on phones; none is ever cut. The filter lives in the URL, `/archivo?dificultad=facil|media|dificil|pictogramas`, so a reload or a shared link keeps it; an unknown value means `Todos` (the URL is left as is). `Aleatorio` picks within the filtered list (unplayed first) and is disabled when the list is empty. A tier with no puzzles shows `Todavía no hay rompecabezas de dificultad <tier>.` instead of the list; without pictogram puzzles it reads `Todavía no hay rompecabezas de pictogramas.`

## How to get to it (user POV)

Open any puzzle and look next to the title. Open `Archivo`, tap `Fácil`, reload: the chip stays active and the URL shows `?dificultad=facil`. `Pictogramas` does the same with `?dificultad=pictogramas`.

## Driving it with Playwright

- Meter: `getByRole("img", { name: "Dificultad: fácil", exact: true })`; `data-tier` holds the tier and each bar has `data-lit="true|false"`, so `locator("[data-lit='true']").count()` is the number of lit bars (1, 2, 3). Scope to `getByRole("dialog")` for the end screen's meter and to a row's link for the archive.
- Filter: `getByRole("group", { name: "Filtrar rompecabezas" }).getByRole("button", { name: /^fácil$/i })`, then `page.waitForURL(url => url.searchParams.get("dificultad") === "facil")`; the pressed chip is `getByRole("button", { name: "Todos", pressed: true })`. Rows are `getByRole("list", { name: "Rompecabezas" }).getByRole("listitem")`; poll their count, the list re-renders right after the URL changes. A direct load of `/archivo?dificultad=facil` first shows the prerendered full list with `Todos` pressed, then filters once hydrated (`useHydrated`), so poll the row count after a reload.
- Share text: the clipboard string's second line is `Dificultad: <tier name>`.

`scripts/smoke.ts` groups the playable puzzles by tier from `puzzles/` and, for each filter that has puzzles (the tiers and `Pictogramas`), asserts the list, its marks (bars or icon) and the one pressed chip after a tap and after a reload, and that `Aleatorio` opens one of its puzzles. It also asserts the empty copy of each filter without puzzles, the `?dificultad=brutal` fallback to `Todos`, and takes one header screenshot per tier that has a text puzzle, in light and dark mode (`header-<tier>.png`, `header-<tier>-dark.png`).

## Gotchas

- The tier is not the group color: `DIFFICULTY_CLASSES` (amber, lime, sky, fuchsia) paint the solved bars; the meter uses emerald, yellow and red (`src/components/difficulty.ts`).
- The meter is a `role="img"` with an `aria-label`; its visible tier name is part of that image, so `getByText("fácil")` finds the name inside the meter, not a separate element.
- Which filters have puzzles depends on `puzzles/`; the smoke script skips the empty-copy assertion (and says so) when every filter has at least one. To see it for `Pictogramas`, build a scratch copy of the repo without its pictogram puzzles, in `puzzles/` and in `rotation.json`.
