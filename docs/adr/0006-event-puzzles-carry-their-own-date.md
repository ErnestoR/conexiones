# 6. An event puzzle carries its own date and stays out of the rotation

Changed in part by [0014](./0014-each-puzzle-has-its-date-and-opens-at-midnight.md): every puzzle has a date, there is no rotation, and a day can have several themed puzzles, locked until it begins.

2026-12-23 · [PR 14](https://github.com/ErnestoR/conexiones/pull/14)

## Decision

A puzzle with a `theme` and a `date` is the daily puzzle on that date, in each player's local time. The regular puzzle of that day loses its turn. The date is in the puzzle's own file, and a themed puzzle never enters `puzzles/rotation.json`.

## Why

- The user wanted special days, starting with Navidad, to have their own daily puzzle.
- The rotation repeats, so a themed puzzle in it would come back out of season.
- With the date in the puzzle's file, no other day moves and the deploy stays the only writer of the rotation ([0005](./0005-the-deploy-dates-new-puzzles.md)). Taking the date away needs no repair.

The price: an event puzzle has to be deployed before its day starts, or that day's puzzle changes for everyone when it lands. It can also be played from the archive as soon as it is deployed.

## What would change our mind

- An event that lasts several days or returns every year: `date` is one day of one year.
- Wanting an event puzzle to stay hidden until its day.
