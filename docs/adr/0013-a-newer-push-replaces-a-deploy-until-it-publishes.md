# 13. A newer push replaces a deploy, until it publishes

Changed in part by [0014](./0014-each-puzzle-has-its-date-and-opens-at-midnight.md): the deploy records no days. It still waits, so that an older build is never published last.

2026-12-24 · [PR 33](https://github.com/ErnestoR/conexiones/pull/33)

## Decision

A push to `main` cancels an older deploy that is still building or testing. One that has passed its tests is never cut off: it publishes and records its days, and the newer one waits for it before it builds. "Publish without the full tests" ([0010](./0010-full-tests-block-the-deploy-not-the-merge.md)) is never cancelled by a push: it waits for the deploy before it, and the ones after it wait for it.

## Why

- The user asked not to build again for every push. Each deploy builds the newest `main`, so the last one has everything.
- A deploy cut off between the publish and `record` would leave puzzles live on days that `main` does not know ([0005](./0005-the-deploy-dates-new-puzzles.md)).
- The wait is a step that asks GitHub which earlier deploys are running, because a concurrency group cannot do it. One group for the whole run either cancels the publish too or lets no newer run in to cancel the tests. Separate groups for testing and publishing leave a gap in which the newer run builds without the days that the older one is about to record.
- Turned down: cancelling the whole run, with `if: always()` on the publish and `record` so that they go on. Every step of both would need it too, and a push would still cancel the emergency run.

The price: a deploy that waits holds a runner, for up to 25 minutes before it gives up with an error, and pushes that never stop coming would keep the site from updating.

## What would change our mind

- The dates no longer being chosen by the build: then testing and publishing could be two plain groups.
- GitHub letting one job hold a group for the jobs after it.
