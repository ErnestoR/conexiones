---

paths:

- ".github/**"
- "docs/deploy.md"

---

# CI and the deploy

- `ci.yml`: `pnpm check` and `pnpm build` on every push to a pull request, but not while it conflicts with `main`. On a branch without one: `gh workflow run ci.yml --ref <branch>`.
- `full-tests.yml`: one build, a job for each part of `pnpm smoke --list`, and the generator's `check`. On a pull request it informs and does not block; a change of Markdown alone skips it, except the generator's prompts.
- `deploy.yml`: on `main`, calls the full tests and publishes the build that they tested only if all pass ([record 10](../../docs/adr/0010-full-tests-block-the-deploy-not-the-merge.md)). A newer push cancels a deploy until it publishes, so a cancelled one is not a failure ([record 13](../../docs/adr/0013-a-newer-push-replaces-a-deploy-until-it-publishes.md)). To publish anyway, or to retry: [deploy.md](../../docs/deploy.md).
- **Logs and artifacts are public:** no workflow uploads screenshots or prints a puzzle's words.
- The runner's letters are narrower than an iPhone's or a Mac's, so a word can fit there and not here: the local result counts.
- To see a failure of the full tests, build the branch and run that part locally, with `TZ=UTC` for one about dates.
- `main` takes only pull requests, the owner's included, by a ruleset on GitHub ([record 11](../../docs/adr/0011-main-takes-only-pull-requests.md)).
