# 20. An update downloads only what changed

2026-12-29 · [PR 53](https://github.com/ErnestoR/conexiones/pull/53)

## Decision

- The build checks every puzzle and gives the game only what it shows or needs for a tip. The editor's notes stay in `puzzles/`. The game itself checks only saved games.
- The libraries, each month of puzzles and each month's new pictures are files of their own ([chunks.ts](../../scripts/chunks.ts), [build-pictogram-font.ts](../../scripts/build-pictogram-font.ts)).
- The build fails when the first board needs more JavaScript than a limit ([first-board.ts](../../scripts/first-board.ts)).

## Why

- The user asked how much a player downloads, and chose to make it smaller in two steps. This is the first.
- Everything was in one file, all puzzles with their notes too. The first board waited for 478 KB of JavaScript, and now for 330. A changed line of code cost 489 KB and costs 53; an invented February cost 962 and costs 198.
- `src/offline/page.ts` stays in the main file. That one names all the others, so its name changes when any of them does, which is how an open page finds out that it is old ([0009](./0009-offline-play-asks-for-the-newest-deploy-first.md)).
- All the months are still in the first board. Loading only the ones that a page shows is the second step ([0023](./0023-a-page-loads-only-the-month-that-it-shows.md)). Two more full months fit under the limit until then.

The price: a release has 40 files instead of 27, and each month adds about ten. The first update to this downloads everything once more, 646 KB. The whole font is 10 KB larger.

## What would change our mind

- Puzzles that do not come with the build, from a server for example: the game would have to check them again.
- So many files that a launch gets slower for their number.
