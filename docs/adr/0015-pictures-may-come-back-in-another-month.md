# 15. Pictures may come back in another month

2026-12-24 · [PR NN](https://github.com/ErnestoR/conexiones/pull/NN)

## Decision

The generator compares the pictures of a new pictogram puzzle only with those of the same calendar month. Within it an ordinary puzzle may reuse two; a themed one, any number. Words are still compared with every earlier puzzle, and categories never repeat. The same four pictures never make a group twice, in any month ([Pictures by month](../../tools/puzzle-pipeline/README.md#pictures-by-month)).

## Why

- There is a pictogram puzzle every day, and each one took its pictures away for good. The good ones had almost run out.
- The user decided it: a picture of December can be used again in January, not in December again, except on special dates like Christmas.
- Four pictures that were a group are found at once, also under a new category name. Three can be part of a new idea, so only the four are refused.

The price: a puzzle has its day before the first model call, and a run that finds the day taken may have to change the puzzle. Puzzles made before this rule repeat a few pictures within a month, so `pnpm validate:puzzles` does not check it.

## What would change our mind

- A month in which players notice pictures of the month before.
- A full month of daily puzzles running out of good pictures too.
