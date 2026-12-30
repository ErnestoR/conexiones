---

paths:

- "src/data/{themes,theme-icons,pictogram}*"
- "src/components/{ThemeMark,theme,PictogramIcon,DifficultyIndicator,difficulty,levels,contrast,KidsIcon,ProgressMark}*"
- "scripts/{build-icons,build-pictogram,build-theme-icons,noto-emoji}*"

---

# Themes, pictograms, icons and colors

- **Contrast:** every icon, difficulty bar and mark has 3:1 on every row and day where it can be, also in a theme's tint, and text has 4.5:1, in light and dark. `src/components/contrast.test.ts` holds them to it: add each new mark or color there.
- Nothing is told apart by color alone: an unlit bar is hollow, and each result has a shape of its own.
- Icons are flat inline SVGs, no emoji font. The archive and text puzzles load no font.

## Themes

- `src/data/themes.json` is the only place that defines a theme. How to add one: [Adding a theme](../../tools/puzzle-pipeline/README.md#adding-a-theme). Its `days` are in no other theme.
- Never rename or delete an id that a puzzle uses.
- The mark (`Tema: <nombre>`) goes after the difficulty meter, never instead of it. The tint, and the ribbon, are on archive rows and calendar days only, faint enough to read everything on them: look at `archive-themes.png` from `pnpm smoke looks`.

## Pictograms

- A pictogram puzzle is always `medium`, or `easy` for kids. Pictures and words never mix in a puzzle.
- An entry is one bare emoji code point that `pictogram-coverage.json` lists, without joiners, flags or skin tones. Its label is a lowercase Spanish noun, unique in the puzzle.
- **A label is learnt after the game.** Before that it is only the tile's `aria-label`, never visible text nor a `title`. The end screen shows each glyph with its name.
- The font is Noto Emoji (SIL OFL 1.1, `licenses/`), cut at build time to the glyphs in `puzzles/` and `src/data/demos.ts`, in the color of the text, `font-display: block`. Only tiles, solved bars and the end screen use it (`font-emoji`). The rest of the page keeps the system's emoji.
- The mark of a pictogram puzzle is a drawn 😛 (`PictogramIcon.tsx`) in the meter's place, with its name beside it except in archive rows.

## App icon

Flat, in the four group colors, inside the circle that Android's masks keep. Change the drawing in `scripts/build-icons.ts`, then `pnpm build:icons`.
