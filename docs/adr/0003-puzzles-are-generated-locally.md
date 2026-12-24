# 3. Puzzles are files in the repo, generated on the user's computer

2026-12-22 · [PR 2](https://github.com/ErnestoR/conexiones/pull/2), [PR 3](https://github.com/ErnestoR/conexiones/pull/3)

## Decision

Each puzzle is a JSON file in `puzzles/`. A generator run by hand on the user's computer writes them, and merging them to `main` publishes them. The live site never generates anything.

The generator calls Claude through `claude -p`, on the user's Claude plan. When `ANTHROPIC_API_KEY` is set, it uses the Anthropic SDK instead.

## Why

- The user wanted to make puzzles in batches of any size on their own computer, and publish each batch when it was ready.
- One model call is not trusted to make a good puzzle. Each puzzle goes through several calls and checks first, and a rejected candidate never reaches `puzzles/`.
- The first version needed an API key, which the user's computer did not have. The user asked to use their Claude plan instead.

Why the `claude` command and not the Agent SDK, and what it cannot do: decision 10 in [PLAN.md](../../tools/puzzle-pipeline/PLAN.md).

## What would change our mind

- The plan no longer covering `claude -p`. Setting an API key is enough; no code changes.
- Wanting puzzles made on demand for a player. That needs a server to hold the key ([0001](./0001-static-site-on-github-pages.md)).
