# 12. The generator imports the game's puzzle rules

2026-12-24 · [PR 27](https://github.com/ErnestoR/conexiones/pull/27)

## Decision

What makes a puzzle valid is written once, in `src/data/`. The generator stays a package of its own and imports those files by relative path, through one module ([game.ts](../../tools/puzzle-pipeline/src/game.ts)). There is no shared package and no pnpm workspace.

## Why

- With a copy on each side the two had drifted: the generator accepted five kinds of puzzle that the game then refused, after the model calls were paid for.
- The clue rules were already shared this way. Both sides run TypeScript as it is, so nothing has to be built or moved, and the site stays the same.
- The user wanted this step only, and decided against turning the repo into a monorepo.

The price: the generator needs the root's `pnpm install` as well as its own, because the game's schema imports zod from there. There are two installed copies of zod, so the generator calls the game's functions and never combines its schemas with its own.

## What would change our mind

- A third program that needs the rules.
- The two packages needing versions of zod or TypeScript that no longer accept the same files.
