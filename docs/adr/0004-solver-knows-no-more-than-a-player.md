# 4. The blind solver knows no more than a player

2026-12-22, theme added 2026-12-23 · [PR 2](https://github.com/ErnestoR/conexiones/pull/2), [PR 14](https://github.com/ErnestoR/conexiones/pull/14)

## Decision

A second, separate Claude call solves each new puzzle before it is accepted. It gets the 16 entries as the board shows them, plus the theme's name on a themed puzzle, or a note that the entries are pictures on a pictogram one. It never gets categories, clues, difficulty, decoys, the subject text or the first call's conversation.

## Why

- It stands in for a player. Its answer shows whether the puzzle can be solved and whether a second solution exists, which means little if it has seen the intended one.
- Players read the theme before they start. Without it, a themed board looks harder than it is, and overlaps that the theme suggests go unnoticed.
- The subject text would give away the angles the groups come from, and players never see it.

Players do see the difficulty tier, but the solver does not: [its prompt](../../tools/puzzle-pipeline/prompts/solver.v1.md) asks for its own estimate of each group's difficulty.

## What would change our mind

Players seeing something new before they start: the solver should then see it too. A solver that fails good puzzles is a reason to change its prompt or the scoring, not to show it more.
