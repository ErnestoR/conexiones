# 5. The deploy gives new puzzles their dates, not the publish command

Changed in part by [0011](./0011-main-takes-only-pull-requests.md): the dates reach `main` through a pull request.

2026-12-23 · [PR 10](https://github.com/ErnestoR/conexiones/pull/10)

## Decision

`puzzles/rotation.json` says which puzzles start on which date. Only the deploy workflow adds to it, and it commits the new dates to `main` once the site is up. How the dates are chosen: [The daily rotation](../../tools/puzzle-pipeline/README.md#the-daily-rotation).

## Why

- Adding puzzles must not change today's puzzle or a past one. The first version counted days modulo the number of puzzles, so once each puzzle had had its day, adding more changed today's.
- Only the deploy knows the day puzzles go live. A date set when publishing can be over by the time the pull request is merged.
- The dates are committed after the deploy, so a failed deploy leaves none behind.

Turned down: working the dates out from git history. It needs no commit, but breaks when deploys fail for days or an old commit is pushed.

The price: the workflow writes to `main`, so pull before generating or publishing again.

## What would change our mind

- The workflow no longer being allowed to push to `main`.
- Puzzles reaching players some other way than a deploy, such as from a server.
