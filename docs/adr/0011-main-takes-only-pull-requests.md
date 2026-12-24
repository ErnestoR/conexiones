# 11. main takes only pull requests, from the deploy too

Changed in part by [0014](./0014-each-puzzle-has-its-date-and-opens-at-midnight.md): the deploy no longer dates puzzles, so there is no `record` job.

2026-12-24 · [PR 26](https://github.com/ErnestoR/conexiones/pull/26)

## Decision

A ruleset on `main` refuses direct pushes, force pushes and deletion, for everybody, the owner included. A pull request needs no approval and no passing check ([0010](./0010-full-tests-block-the-deploy-not-the-merge.md)), so the owner merges their own.

The deploy still dates new puzzles ([0005](./0005-the-deploy-dates-new-puzzles.md)). Its `record` job now opens a pull request with the dates and merges it with the workflow's own token.

## Why

- **GitHub Actions cannot be let past the rule here.** In a repository of a personal account, GitHub refuses the Actions app as a bypass actor. It accepts the `github-actions[bot]` user and the write role, but the workflow's push is refused all the same, and the write role lets the owner push. All tried on scratch branches.
- **The other ways in need a secret** to keep, which can leak: a deploy key, or a personal token, which acts as the owner, who would then have to be let past the rule too. Neither was tried.
- **Dates kept off `main`**, on a branch of their own, would leave the checks, `pnpm dev` and `--replace-all` without the schedule they read from `puzzles/rotation.json`.

The price: the setting "Allow GitHub Actions to create and approve pull requests" has to stay on, or `record` fails. A workflow with write permission can merge its own pull request, no more than it could push before; one from a fork gets a read-only token. `git push --dry-run` does not show the refusal; only a real push does.

If only `record` fails, the site is live with days that `main` does not know. "Re-run failed jobs" records those days; "Re-run all jobs" builds again and can pick others. The failed job says so. Refusing the second was turned down: the next re-run would start from the refused attempt, which no longer has the days.

## What would change our mind

- Required approvals or checks: `record` could no longer merge its own pull request.
- GitHub accepting the Actions app as a bypass actor here, or the repository moving to an organization, where it may be accepted.
