# Feature map

One file per player-facing feature. Each says what it is, how a player reaches it, how to drive it with `scripts/smoke.ts` (Playwright), and what proves it works.

| Feature                    | File                                               | Smoke coverage                                                                                                  |
| -------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Daily puzzle               | [daily-puzzle.md](./daily-puzzle.md)               | renders 16 tiles from the shell                                                                                 |
| Playing a puzzle           | [play.md](./play.md)                               | solve slides into the first row, one-away keeps the selection, repeat, shuffle, loss reveal, reduced motion     |
| End screen and share       | [end-screen.md](./end-screen.md)                   | confetti before the dialog, flat result grid, emoji only in the clipboard text, explanations                    |
| Persistence and archive    | [persistence-archive.md](./persistence-archive.md) | reload, archive status                                                                                          |
| Difficulty tier            | [difficulty.md](./difficulty.md)                   | meter on the puzzle page and end screen, `Dificultad` line in the share text, archive filter via `?dificultad=` |
| Deep links on GitHub Pages | [deep-links.md](./deep-links.md)                   | prerendered page, 404 fallback                                                                                  |
