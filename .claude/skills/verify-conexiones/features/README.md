# Feature map

One file per player-facing feature. Each says what it is, how a player reaches it, how to drive it with `scripts/smoke.ts` (Playwright), and what proves it works.

| Feature                    | File                                               | Smoke coverage                  |
| -------------------------- | -------------------------------------------------- | ------------------------------- |
| Daily puzzle               | [daily-puzzle.md](./daily-puzzle.md)               | renders 16 tiles from the shell |
| Playing a puzzle           | [play.md](./play.md)                               | solve, one-away, repeat, shrink |
| End screen and share       | [end-screen.md](./end-screen.md)                   | emoji grid, explanations        |
| Persistence and archive    | [persistence-archive.md](./persistence-archive.md) | reload, archive status          |
| Deep links on GitHub Pages | [deep-links.md](./deep-links.md)                   | prerendered page, 404 fallback  |
