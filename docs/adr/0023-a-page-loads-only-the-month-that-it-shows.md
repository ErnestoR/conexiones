# 23. A page loads only the month that it shows

2026-12-29 · [PR 58](https://github.com/ErnestoR/conexiones/pull/58)

## Decision

- The app has an index with a card for every puzzle: number, day, type, theme and audience, never a word, a category or a clue. What is in the puzzles is in a file a month, and in another for the month's kids puzzles ([puzzle-plugin.ts](../../scripts/puzzle-plugin.ts)). A page asks for its own month's, before its scripts are here ([months.ts](../../src/data/months.ts)).
- When a month does not arrive, the page says so and has a button to try again. If a newer deploy has taken the file away, the page loads itself again, once for each version in a tab, so two versions that take turns cannot keep it loading. Calendars and the archive's list never wait: a result that needs the month says `Por cargar`.
- The routes stay in the main file.

## Why

- This is the second step of [0020](./0020-an-update-downloads-only-what-changed.md). With all the puzzles in the first board, each month made everybody wait longer. Now it waits for the 72 KB of one month: 232 KB instead of 332, and 2.6 s instead of 3.2 on a simulated slow phone (3.8 instead of 4.8 with pictures).
- The index is in the main file, because calendars, locks and `Aleatorio` need all of it at once. It has 2 KB for two months and grows by 0.9 a month. The limit in [first-board.ts](../../scripts/first-board.ts) is 25, two years from now.
- The page's head asks with `fetch` and hands the answer to the scripts. With a preload link WebKit downloaded the month twice on nearly every visit: at 180 KB/s the board took 3 s instead of 2.
- The files are data, not scripts: a script that fails to load cannot be asked for again on the same page.
- The page before stays for a second at most, and then the new one has a placeholder of its own. The router's placeholder stays for 0.8 s even when the file is on the device, so every puzzle would open later without a network.
- Files of their own for the routes made no page smaller, and the main file has to be the one that tells releases apart ([0009](./0009-offline-play-asks-for-the-newest-deploy-first.md)). They also did harm: when the code of a route does not come, the router loads the page again. In WebKit, opening a puzzle right after the archive stopped that download, and the reload took the player back: 9 of 30 times without a network, and 0 of 30 since. `pnpm build` fails when any code comes after the page.

The price: a page can now be without its puzzles, which is one more thing to say, to test and to keep the focus through. A calendar does not know how a month's games went until that month is here.

## What would change our mind

- An index over its limit: the main file would keep the last year, and the calendars would ask for the others.
