---

paths:

- "src/game/**"
- "src/components/{Game,LockedPuzzle,NewDayNotice,reset,useToday,EraseProgress}*"
- "src/routes/{index,ninos,rompecabezas}*"

---

# Game logic, days and saves

`src/game/` imports no React and no DOM and knows nothing of timing. Components call it and never work a rule out again. The guesses are the game: solved groups, mistakes and the result come from them. A new state goes into the typed engine, not into conditions spread over components.

## Saves, stats and streaks

- All of it is in the player's localStorage under `conexiones:`: `puzzle:<id>`, `stats`, `resets`, `tutorial`, `tutorial:kids`, `sound`, `appearance`, and copies of what could not be read under `puzzle:aside:`. It is nowhere else, and offline an older version of the site can still be running next to a newer one. `/privacidad` tells players what is kept on the device: saving something new changes that page too.
- A save from an older version loads whole: one without `tips` has used none. One whose 16 words are not the puzzle's starts the puzzle again ([record 2](../../docs/adr/0002-progress-stays-on-the-device.md)). `liveSaves.ts` has what the published version saved: add to it, never edit it.
- **Nothing is saved over what cannot be read** (`saves.ts`, the only way to a key): a newer version's save stays as it is, a damaged or odd one is copied first, and its good part goes on. A new field keeps `v` at 1; a new meaning needs a new `v` ([record 27](../../docs/adr/0027-what-cannot-be-read-is-never-saved-over.md)).
- Only `openProgress` saves progress. Every saved game carries the number of resets, so that nothing from before `Borrar progreso` comes back, not from an open tab either ([record 21](../../docs/adr/0021-erased-progress-is-counted-so-nothing-brings-it-back.md)).
- A puzzle counts once on a device, in the stats and for the site's counter: a reload, an old result or a second tab adds nothing, and a tab where nothing was guessed never writes over what another one saved.
- The streak counts days. The first win among the puzzles that the home page shows that day adds one; a loss breaks it only when the day has nothing left to win; a day without puzzles never does. A win after midnight counts for the day that the page still shows. `FIRST_DAY` is day 0 of the saved streaks and never moves.
- A kids game is saved, but never touches the stats or the streak.

## Days and locks

- A puzzle opens at midnight where the player is, also with the page open or offline, and stays open. Before that nothing shows its words, and a loader never returns a puzzle: that would write it into the built page. That the site's files have them is accepted ([record 14](../../docs/adr/0014-each-puzzle-has-its-date-and-opens-at-midnight.md)).
- A day without puzzles shows the latest day that has some, and says so.
- Midnight never takes the board away from a player: the home page offers the new day, or shows it when the player comes back to the app (`useDayInPlay`).

## Tips and shared text

- A game has three tips, always clue, pair, category, each about the easiest group not solved when it is asked for. They cost no mistake. The pair is the same for everybody and never two words of one decoy.
- The shared text has no word, category or clue, and says only how many tips were used. For a kids puzzle it names the day, not the number.

Boards in `fixtures.ts` are shown in pull requests: they are like no real puzzle, also in their ideas. When a new puzzle breaks this, change the board.

Browser tests: `pnpm smoke play`, `days`, `tips` and `errors`.
