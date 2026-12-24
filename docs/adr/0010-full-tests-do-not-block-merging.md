# 10. The full tests run on every pull request but block nothing

2026-12-24 · [PR 20](https://github.com/ErnestoR/conexiones/pull/20)

## Decision

Every pull request that changes more than documents plays the built site in a browser and runs the generator's tests ([full-tests.yml](../../.github/workflows/full-tests.yml)). A red result only informs: `main` has no branch protection, ruleset or required check, and the deploy does not wait for these tests.

## Why

- The user merges their own pull requests and asked for merging to stay as it is.
- The deploy pushes the new puzzles' dates straight to `main` ([0005](./0005-the-deploy-dates-new-puzzles.md)). A required check or a ruleset could reject that push, after the site is already up with those dates.

The price: a red pull request can be merged, and two that are green apart can break the site together.

## What would change our mind

- A broken site that these tests had caught, or would have caught on `main`. The first step is then to run them in the deploy before it publishes, which stops no push.
- Somebody other than the user merging.
- The deploy no longer pushing to `main`.
