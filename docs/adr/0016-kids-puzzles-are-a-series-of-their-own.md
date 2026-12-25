# 16. Kids puzzles are a series of their own

2026-12-25 · [PR 45](https://github.com/ErnestoR/conexiones/pull/45)

## Decision

A puzzle for primary school children says so in its file (`"audience": "kids"`). It is always easy, also with pictograms, and it takes a place of its own in the day, so it never counts as the day's easy or pictogram puzzle. The generator makes it with its own prompts and compares it only with other kids puzzles ([Kids puzzles](../../tools/puzzle-pipeline/README.md#kids-puzzles)). It shares the folder and the numbers with the rest.

## Why

- The user asked for a kids section with one puzzle a day. The easy level uses words that children do not know yet, and it asks for traps.
- The words that children know are few. Held against the words of every ordinary puzzle, there would soon be none left; for the same reason four of them may come back instead of two.
- A judge reads every kids puzzle for words that the players may not know, and one is enough to reject it. The blind solver cannot see that problem: it is an expert, and knows every word.
- One series of numbers keeps saves and shared results as they are, because they name a puzzle by its number.

The price: an ordinary puzzle and a kids one can have the same category, and somebody who plays both can notice it.

## What would change our mind

- Children who still ask what a word means.
- A month in which the kids puzzles run out of plain ideas.
