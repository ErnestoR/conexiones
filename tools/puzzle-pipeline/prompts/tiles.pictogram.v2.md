# Tiles: pictogram

This puzzle is a **pictogram special**: all 16 tiles are pictures instead of words, like the picture editions of the New York Times game. The tier rules above still apply (this puzzle is always commissioned at the medium tier); where the rules below differ from the brief or the tier, these win.

## What a tile is

- Every entry is exactly one emoji glyph: a single Unicode code point, written bare (no variation selector, no zero-width joiner, no flag, keycap, skin tone or gender sequence). `🦒`, `🚒`, `🌵`, `🪁` are fine; `👩‍🚀`, `🇲🇽`, `1️⃣`, `👍🏽` are not.
- The glyph must exist in Google's **Noto Emoji** font (the monochrome one). Prefer emoji from Unicode 13 or earlier; the pipeline rejects any glyph the font lacks, so avoid the newest additions and anything exotic.
- The app draws the glyphs in one color at about 36 pixels, with no shading. Pick objects, animals, plants, food, places, vehicles, tools, clothes, weather and the like, whose silhouette reads instantly at that size. Avoid faces and hands (they all look alike in monochrome), abstract symbols, arrows, flags, signs and anything that depends on its color to be recognized.
- Never mix: no words, letters or numbers on the board.

## Labels

- Return `labels`: one entry per glyph, `{ "glyph": "🦒", "label": "jirafa" }`, the natural Spanish name an ordinary adult in Mexico or Latin America says when naming that picture. One or two words, no article, lowercase unless it is a proper noun; names must be unique.
- Players never see the names while playing; they see them only on the end screen, next to each glyph. So a group must be solvable from the picture alone, or from the name the picture obviously has. If a picture has two common names (`coche`/`carro`, `plátano`/`banana`), the category must work with the one you give as the label and the explanation must mention the other.

## Categories

Design the four groups so that recognizing the pictures is only the first step:

- At least one **visual or semantic** group that works purely from what is shown: things that are red, things with wheels, lo que llevas a la playa, things that are hollow, things you plug in.
- A **cultural** group is welcome: lo que hay en una posada, símbolos de un país o de una fiesta, lo que hay en un altar de muertos.
- At least one group (blue or purple) that only works **through the Spanish names**. Prefer, in this order:
  1. names that complete an **expression people say in Mexico**: an idiom, a saying, a compound name (`___ de mar`: caballo, estrella, lobo, erizo);
  2. names with a **double meaning** in Mexico: `gato` the animal and the car jack, `ratón` the animal and the computer mouse, `banco` the bench and the bank.

  Tricks with the sound or the letters of a name are the last resort, for when neither of those gives four good entries. The group's explanation must name every glyph and spell out the rule.
- Every expression and every second meaning must be one that an ordinary adult in Mexico uses or hears. If it belongs to Spain or to another country, or you are not sure that it is said in Mexico, build the group on something else.
- The examples here show what is meant. They are not ideas to use.
- Keep every `category` to about 40 characters: a solved bar has two short lines for it on a small phone, and a longer one is rejected.
- Keep the progression: yellow is the obvious picture group, purple is the name-based trick.

## Misdirection

- Use look-alike glyphs: a full moon and a cookie, a tomato and an apple, a cricket ball and a planet; a glyph that obviously fits a visual set but completes a name-based one; two pictures with the same name that belong to different groups.
- The brief's decoy minimums still apply, counted over glyphs; `misdirections[].words` lists glyphs.
- Never rely on a glyph being ambiguous because it is hard to recognize: a tile that players cannot name is a flaw, not a trick.

## Output

- `words` and `groups[].words` hold the glyphs. Set `"difficulty": "medium"`.
- `category` and `explanation` stay in Spanish; the explanation of a name-based group spells the names out.
