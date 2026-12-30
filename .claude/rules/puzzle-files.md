---

paths:

- "puzzles/**"
- "src/data/**"
- "scripts/{puzzle-files,puzzle-plugin,schedule-puzzles,validate-puzzles}*"

---

# Puzzle files

`src/data/` has the only copy of what makes a puzzle valid: `puzzleFile.ts` (the file), `clues.ts`, `pictograms.ts`, `schedule.ts` (days). The game's checks, the scripts and the generator all use it ([record 12](../../docs/adr/0012-the-generator-imports-the-games-rules.md)). After changing a rule there, run `pnpm -C tools/puzzle-pipeline check` too. `pnpm validate:puzzles` finds broken files; the rest is up to you.

## The file

`puzzles/NNN.json` is named after its `id`, in three digits. The keys, in this order:

- `id`, `language` (`es-MX`), `audience` (only `kids`), `difficulty` (the tier), `tiles` (only `pictogram`), `theme` (an id of `themes.json`), `date`
- `words`: the 16 entries, shuffled; this is the order on the board
- `groups`, `yellow` to `purple`: `difficulty`, `category`, `clue`, `mechanic`, `words`, `explanation`
- `labels`, on a pictogram puzzle: the Spanish name of each glyph
- `misdirections`: `apparentCategory`, `words`, `type`, `explanation`
- `validation`: `uniqueWords`, `alternativeCompleteSolutionsFound`, `confidence`, `editorialNotes`

`mechanic`, `validation` and all of a misdirection but its `words` are the editor's notes. The build gives the game only what `playerSchema` names. The words of a misdirection are there for the second tip and are never shown.

## Days

- A day has at most one `easy`, `medium`, `hard` and `pictogram` puzzle, and one for kids. A pictogram puzzle is never the day's medium one, nor a kids puzzle its easy one. Easy, medium and pictogram make a day complete; a missing hard one is never shown as a gap.
- The date of a puzzle that has opened never changes. `pnpm schedule:puzzles` gives dates to the others.
- A category, clue or explanation can be corrected at any time. Changing one of the 16 words of a puzzle that has opened starts it fresh for everybody who played it ([record 2](../../docs/adr/0002-progress-stays-on-the-device.md)): ask the owner first, and write no code to avoid it.
- The `days` of a theme are kept for its puzzles: nothing gives them out by itself, and a themed puzzle gets its date by hand.
- Numbers 900 to 999 are placeholders for development, played only while there is no real puzzle.

## Quality, which no check sees

- One clear category for each group, from an obvious one to wordplay in purple (hidden words, `___ de ___`, things that are also something else). At least one decoy fits two groups but completes only one.
- Words known across Latin America, regionalisms only in purple, accents proofread. In a kids puzzle, only words that children use.
- A clue helps, is true of all four entries, does not point at another group and does not give the category away. Read it with the whole board in front of you.

## Adding a puzzle

With [the generator](../../tools/puzzle-pipeline/README.md). By hand: the next free number, then `pnpm -C tools/puzzle-pipeline write-clues`, `pnpm schedule:puzzles --write` and `pnpm validate:puzzles`. Play it once with `pnpm dev` at `/conexiones/rompecabezas/NNN`; one for a later day opens only if you give it a past date meanwhile. Merge it before its day starts.

## What the game may import

`puzzleFile.ts` and `zod` are for the build, the tests and the generator, never for the game, which trusts what the build has checked. `puzzles.ts` is the index, a card for each puzzle and nothing that is in it; only `months.ts` brings the content.
