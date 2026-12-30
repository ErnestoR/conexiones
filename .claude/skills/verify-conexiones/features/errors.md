# When something breaks

An error takes away only its own part of the page, and what is saved is never lost to it. Why: records [27](../../../../docs/adr/0027-what-cannot-be-read-is-never-saved-over.md) and [28](../../../../docs/adr/0028-an-error-takes-away-only-its-own-part.md).

## What a player sees

- **The page broke:** `Algo salió mal` under the top bar, with `Volver a cargar` and `Ir a los de hoy`. In the kids section the words are simpler and the link is `Ir al de hoy`. That what was played is still saved is said only when something is. The title has the focus, and the text is read out once.
- **The same error after `Volver a cargar`:** `Volvió a fallar`, with a link to the archive too (`Otros días` for kids). Nothing loads by itself.
- **The tutorial, the menu, the question before erasing or the end screen broke, or something failed after a tap:** it closes, and a dialog over the board says `Algo salió mal`, with `Seguir` and `Volver a cargar`. The game goes on.
- **The confetti, the sound or the counts:** nothing. **The top bar:** only `Conexiones` is left. **The archive's calendar:** a sentence in its place; the list works.
- **The game's code did not arrive:** `No pudimos cargar el juego`, with `Volver a cargar`. A script of an extension or of another project that does not arrive changes nothing.
- **An unknown address or puzzle:** says so, with the link to today.

## Odd saves

- **From a newer version** (`v` over 1): `Hay una versión más nueva del juego. Aquí puedes jugar, pero quizá no se guarde.` The board is empty, and what is saved does not change.
- **Damaged:** the puzzle or the stats start again. **Partly odd:** the good part goes on. In both, the save as it was is under `conexiones:puzzle:aside:` from the first save on.
- `Borrar progreso` deletes all of it.

## Driving it with Playwright

`pnpm smoke errors`, all of it in Chromium and WebKit, on invented puzzles:

- `breakAt(page, texts)` changes the built main script on its way to the page, so that it throws wherever it would show one of the texts, or call a method such as `.scrollIntoView`. So any part of the real build can be broken, without a switch for it in the code; `mend` undoes it for the next load. `breakDocument` breaks the whole document at the next page.
- `brokenPartsJourney` breaks each part, plays on and wants the game saved and counted once. `brokenPagesJourney` breaks whole pages, wants no second load and no change in what is saved, mends them, and goes on; it saves `error-light.png`, `error-dark.png`, `error-kids.png` and the same with `-again`. `oddSavesJourney` opens, plays and erases each kind of save.
- What the live version saved is in `src/game/liveSaves.ts`; `src/game/saves.test.ts` has every kind of odd save.

## Gotchas

- An error thrown from an init script does not count as ours, and WebKit hides what it says: break the site's own code instead.
- Right after a tip the buttons do nothing for a moment, also after the notice.
