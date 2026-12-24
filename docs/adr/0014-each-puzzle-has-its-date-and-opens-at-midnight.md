# 14. Each puzzle has its own date, and opens at midnight

2026-12-24 · [PR 36](https://github.com/ErnestoR/conexiones/pull/36)

## Decision

Every puzzle has a `date` in its file: the day it opens, at midnight where the player is. A day has at most one puzzle of each type (easy, medium, hard, pictogram). `puzzles/rotation.json` is gone, and the deploy writes nothing. Dates are given when puzzles are generated or by `pnpm schedule:puzzles` ([Dates](../../tools/puzzle-pipeline/README.md#dates)).
The streak counts days: the first win of a day adds one, and a loss breaks it only when that day has no puzzle left to win. Days without puzzles do not count.

## Why

- The user asked for one puzzle of each type a day from December 1, for a calendar of results, and for later days to stay locked until midnight. One puzzle a day from a rotation that repeats has no days to put in a calendar.
- The reason for dating at the deploy ([0005](./0005-the-deploy-dates-new-puzzles.md)) was that a new puzzle must not change a day that has begun. Now days are planned weeks ahead, and one that arrives late fills a gap in its own day and moves no other.
- With one puzzle a day, the streak rule gives what it always gave, so saved streaks go on.
- Turned down: one file with all the dates. Two branches that add puzzles would always conflict in it.

The price: a day nobody filled shows the latest one before it, and a puzzle merged after its date opens late. A puzzle people could already play is locked again if it gets a later date; what they played stays saved and shows when it opens.

A lock is no secret. The words are in the site's files and in this public repository, and changing the device's clock opens them. The user accepted that: hiding them would take a server ([0001](./0001-static-site-on-github-pages.md)).

## What would change our mind

- Somebody playing for more than fun, for whom the lock has to hold.
- So many puzzles that a phone's first visit gets slow: each adds about 1 KB to it.
