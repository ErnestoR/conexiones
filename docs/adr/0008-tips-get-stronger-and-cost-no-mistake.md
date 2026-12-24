# 8. Tips get stronger and never cost a mistake

2026-12-23 · [PR 18](https://github.com/ErnestoR/conexiones/pull/18)

## Decision

Each game has three tips, always in this order: a written clue, two marked tiles that go together, a category's name. Each is about the easiest group not solved when it is asked for. Tips never count as mistakes; the end screen and the shared text say only how many were used.

## Why

- Some puzzles were too hard, and a stuck player could only guess until they lost.
- Making each tip stronger than the last was the user's choice.
- The marked pair is never two words of one decoy, if the group has such a pair. In 35 of the first 116 groups, simply marking the first two would have confirmed a wrong idea.
- Clues are written after the blind solver is done, so it cannot see them ([0004](./0004-solver-knows-no-more-than-a-player.md)).

Why tips follow the easiest group, and why they cost no mistake, is not recorded.

## What would change our mind

- Players still getting stuck after three tips, or using all three on most puzzles: the puzzles are then too hard, which is the generator's job to fix.
- Results that feel unfair to compare because tips are free.
