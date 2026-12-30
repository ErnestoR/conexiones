# 27. What cannot be read is never saved over

2026-12-30 · [PR 67](https://github.com/ErnestoR/conexiones/pull/67)

## Decision

Before a save is replaced, the game looks at what is there (`src/game/saves.ts`), for every key and in both sections:

- **From a newer version** (`v` over 1): it stays as it is. The puzzle can be played, but nothing is saved over it, and the page says so and loads itself again if the newer version is there.
- **Damaged:** the puzzle or the stats start again. What was there is first copied, as it was, to `conexiones:puzzle:aside:<key>:<n>`. If there is no room for the copy, nothing is saved.
- **Only partly odd:** the good part goes on, and the whole is copied too. Of a game, that is everything up to the first odd guess or tip; of the stats, each number that is one.
- **Settings:** an odd one counts as not chosen, and is copied when the player chooses. An odd reset counter counts as zero ([0021](./0021-erased-progress-is-counted-so-nothing-brings-it-back.md)), and the next reset writes over it.

`Borrar progreso` deletes the copies and what a newer version saved. A new field keeps `v` at 1, and older versions carry it along; a field that changes its meaning needs a new `v`.

## Why

- Opening a puzzle saves it, so one odd value erased a game just by looking at it, and one win turned stats that could not be read into a single game. There is no other copy ([0002](./0002-progress-stays-on-the-device.md)).
- Old tabs and phones that were offline run an older version next to a newer one. That version has to be careful before the format ever changes.
- The copies are under `puzzle:`, because the reset of the versions before this one deletes all of that, so an old tab erases them too.

## What would change our mind

A real change of format, which has to read `v` 1 as well, or a player who wants a copy back: nothing in the game shows one.
