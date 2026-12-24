# 10. The full tests block the deploy, not the merge

Changed in part by [0011](./0011-main-takes-only-pull-requests.md): `main` has a ruleset, but still no required check. [0013](./0013-a-newer-push-replaces-a-deploy-until-it-publishes.md) says what happens when two deploys meet. Since [0014](./0014-each-puzzle-has-its-date-and-opens-at-midnight.md) the deploy pushes nothing.

2026-12-24 · [PR 20](https://github.com/ErnestoR/conexiones/pull/20)

## Decision

The full tests play the built site in a browser and run the generator's tests ([full-tests.yml](../../.github/workflows/full-tests.yml)). On a pull request they only inform: `main` has no branch protection, ruleset or required check. After a merge the deploy runs them on the build it is about to publish. If one fails, that build is not published and the live site stays as it was.

To publish anyway: Actions, Deploy to GitHub Pages, Run workflow, tick "Publish without the full tests".

## Why

- The user merges their own pull requests and asked for merging to stay as it is.
- The deploy pushes the new puzzles' dates straight to `main` ([0005](./0005-the-deploy-dates-new-puzzles.md)). A required check or a ruleset could reject that push, after the site is already up with those dates.
- The user wanted a failure to leave the last good version live. Two pull requests that are green apart can still break the site together, and only the merged build shows it.
- Event puzzles have fixed dates ([0006](./0006-event-puzzles-carry-their-own-date.md)), so a flaky test must not be able to hold one back: hence the manual way.

The price: a deploy takes about a minute and a half longer, and `main` can be ahead of the live site until somebody looks at the failure.

## What would change our mind

- Failures that are mostly flaky tests: publishing by hand would become a habit, and the tests would protect nothing.
- Somebody other than the user merging.
- The deploy no longer pushing to `main`.
