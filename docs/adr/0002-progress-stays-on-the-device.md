# 2. Progress and stats stay on each device

2026-12-22, confirmed 2026-12-23 · [PR 1](https://github.com/ErnestoR/conexiones/pull/1), [PR 9](https://github.com/ErnestoR/conexiones/pull/9)

## Decision

Games and stats are saved in the browser's localStorage. There are no accounts and no sync. The user chose this for now, not for good.

A save counts only if its 16 words are the puzzle's. Correcting a category, clue or explanation keeps progress; changing a word starts that puzzle fresh.

## Why

- It is free, needs no login and is enough for two players.
- Numbers can be reused: `--replace-all` puts a new puzzle under an old number. Before PR 9, the old save kept a win on the new puzzle out of the stats.
- Solved groups, mistakes and the result are worked out from the saved guesses, so a save cannot disagree with the rules.

The price: a phone and a laptop do not share progress, and clearing the browser's data or closing a private window loses it.

## What would change our mind

Wanting the same progress on two devices, or comparing results without sending the shared text. Either one needs a small backend, which would also replace [0001](./0001-static-site-on-github-pages.md).
