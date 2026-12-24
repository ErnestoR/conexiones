# 7. Pictograms and icons are single-color Noto Emoji

2026-12-23 · [PR 6](https://github.com/ErnestoR/conexiones/pull/6), [PR 14](https://github.com/ErnestoR/conexiones/pull/14)

## Decision

Pictogram tiles, theme icons and the pictogram icon are drawn from Google's one-color Noto Emoji, in the app's own colors. Tiles use a font with only the glyphs in `puzzles/`, cut at build time. The icons are inline SVG outlines.

## Why

- The user found the platform's emoji out of place because of their glossy look ([PR 4](https://github.com/ErnestoR/conexiones/pull/4)), and wanted pictures that match the app's colors in light and dark.
- A picture is still one character of text, so the game logic treats it like a word.
- The cut font was 8.4 KB for the first pictogram puzzle; the whole font is 1.1 MB. Pages without pictogram tiles load no font.

The price: a picture has to be a single code point that the font has, so no flags, keycaps or joined emoji. `pnpm dev` and `pnpm build` cut the font first.

Platform emoji remain in the shared text, which can only be plain text, and next to the status in archive rows.

## What would change our mind

- Puzzle ideas that keep needing pictures the font lacks, or that only work in color.
- Players misreading the drawings at tile size.
