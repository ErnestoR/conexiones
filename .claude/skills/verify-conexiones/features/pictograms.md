# Pictogram puzzles

A pictogram special (`tiles: "pictogram"` in `puzzles/NNN.json`) shows a picture on every one of the 16 tiles instead of a word: one emoji glyph drawn in the app's monochrome Noto Emoji subset, in the tile's own text color, about 36 px tall (44 px from `sm`). Players never see names while playing. `labels` (the Spanish name of every glyph) are the tiles' accessible names, the solved bar's screen-reader text and the `glyph NAME` pairs on the end screen. Pictogram puzzles are always `media`; words and pictures never mix. The share text's first line reads `Conexiones #id · Pictogramas` and the archive row carries a `Pictogramas` badge.

## Sub-features

- Subtitle `Forma cuatro grupos de cuatro pictogramas.` under the heading.
- Tiles: `<button aria-label="<label>">` whose only text is the glyph (`data-word` is the glyph too); selected, hover and dark states tint the glyph like text.
- Solved bar: the category, the four glyphs (`aria-hidden`), and the four names in a `sr-only` span.
- End screen: `Conexiones #id · Pictogramas` before the meter; each group lists `glyph NAME` pairs (uppercase by CSS) above its explanation.
- Font: `src/assets/pictograms/font.css` plus one small woff2 per source file, written by `scripts/build-pictogram-font.ts` (which `pnpm dev` and `pnpm build` run first) from the glyphs in `puzzles/`; `font-display: block`, instanced at weight 600; the puzzle page preloads the files with `<link rel="preload" as="font">`. While the font loads the glyphs are blank, never color emoji; with no font at all (offline before the first visit) the system color emoji stand in.
- Archive: a `Pictogramas` pill after the meter, on pictogram rows only. The tier filter has no pictogram chip.

## How to get to it (user POV)

Open the archive, pick the row with the `Pictogramas` badge, or go to `/conexiones/rompecabezas/<id>` of a pictogram puzzle.

## Driving it with Playwright

- Find the puzzle: `playablePuzzles(...).find((p) => p.tiles === "pictogram")`; its `labels` map a glyph to its name. Tap tiles by name: `board.getByRole("button", { name: labels[glyph], exact: true })`; `textContent()` is the glyph.
- Prove the font: after `document.fonts.ready`, the tile span's computed `font-family` starts with `"Noto Emoji"`, `document.fonts.check(`36px "Noto Emoji"`, glyph)` is true, and every `FontFace` whose family is `Noto Emoji` has `status === "loaded"`.
- Prove the names stay hidden: `board.getByText(label, { exact: true }).count()` is 0 for every label during play.
- Solved bar: `board.locator("> div").first()`; glyphs in `locator('[aria-hidden="true"]').innerText()`, names in `textContent()`.
- End screen: `dialog.getByText("· Pictogramas")`; `getByRole("list", { name: "Explicación de los grupos" }).innerText()` is uppercase (CSS), so compare names lowercased.
- Share: the clipboard text starts with `Conexiones #<id> · Pictogramas\nDificultad: media`.
- Badge: a row link's `getByText("Pictogramas", { exact: true })`; count the badges in the list against the number of pictogram puzzles.

`scripts/smoke.ts` runs this on the first pictogram puzzle in light and dark mode, writes `pictogram-board.png`, `pictogram-solved.png`, `pictogram-end.png` and their `-dark` twins, checks the badge once, and prints a `·` line instead when `puzzles/` has no pictogram puzzle.

## Gotchas

- A new pictogram puzzle needs the font rebuilt (`pnpm build`, `pnpm dev` or `pnpm build:pictogram-font`); without it the new glyphs render in the system color emoji font. `pnpm validate:puzzles` already rejects glyphs the font cannot draw (`src/data/pictogram-coverage.json`).
- The woff2 files are never inlined (`assetsInlineLimit` in `vite.config.ts`), so `dist/client/assets/noto-emoji-*.woff2` exist and the preload hrefs are URLs.
- `labels` keys and `words` are the bare glyphs (no U+FE0F), so look names up with `puzzle.words[i]` directly.
- The archive row's accessible name runs on: `Rompecabezas #8Dificultad: mediaPictogramas…`; keep the `(?!\d)` pattern.
- The Explicación list and the solved bar use `innerText`/`textContent` on elements that mix glyph spans and text; match with `includes`, not `exact`.
