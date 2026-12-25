# Tiles: pictogram

All 16 tiles of this puzzle are pictures instead of words. The level above applies to them in full.

## What a tile is

- Every entry is exactly one emoji glyph: a single Unicode code point, written bare (no variation selector, no zero-width joiner, no flag, keycap, skin tone or gender sequence).
- The glyph must exist in Google's **Noto Emoji** font (the monochrome one). Prefer emoji from Unicode 13 or earlier; the pipeline rejects any glyph that the font lacks.
- The app draws the glyphs in one color at about 36 pixels, without shading. Choose only pictures whose outline a child recognizes at once at that size: animals, food, toys, clothes, vehicles, things at home and at school, plants, the sky.
- Leave out what is hard to tell apart in black and white: faces, hands, people, hearts, symbols, arrows, signs, buildings that look alike, similar animals, similar fruits, and anything that needs its color.
- Never mix: no words, letters or numbers on the board.

## One picture, one name

- Children say the same word at once when they see the picture. If some would say one thing and some another («¿es un ratón o una rata?»), choose another picture.
- What the picture is must be as familiar as its name. No picture of something that children here do not see or use.
- Return `labels`: one entry per glyph, `{ "glyph": "🦒", "label": "jirafa" }`: that word, lowercase, without an article, unique. Use the word children in Mexico say.

## Groups

- Groups are about what the things are, what they do, what they are for or where they are found: things that fly, things you wear, animals of the farm. A child finds them by looking.
- Never by the name: no expressions, no double meanings, no sounds or letters.
- Test every picture against all four groups again, now by what it shows. Pictures suggest more than words do: a boat is also a toy, and a fish is also food.
- Keep every `category` to about 30 characters.

## Output

- `words` and `groups[].words` hold the glyphs, and so does `misdirections[].words`. The explanation names the four things in words.
