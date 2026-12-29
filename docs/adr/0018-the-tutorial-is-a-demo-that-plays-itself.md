# 18. The tutorial is a demo that plays itself

2026-12-29 · [PR #49](https://github.com/ErnestoR/conexiones/pull/49)

## Decision

The first puzzle that somebody opens in a section starts with a demonstration: an invented board that plays itself, one sentence a scene, in about 75 seconds, or up to 100 in the kids section. `¿Cómo se juega?` opens it again, with the written rules one tap away.

- It counts as seen when it opens. A save with a guess or a tip means that the player needs none; a puzzle that was only opened does not.
- The board is a real `Puzzle` played by the game's own rules and components.
- Whoever uses the keyboard, or asked for less motion, moves it on by hand.

## Why

- What new players miss is that the four groups can be of very different kinds. The user asked to show that, `¡Casi!`, `Mezclar` and the tips instead of explaining them.
- A practice round was the first idea. It was dropped: it stops whoever does not see the group.
- Seen when it opens, because a tutorial that comes back after a reload is worse than one missed.
- A page cannot tell that a screen reader is running. So the focus starts on `Pausar`, and the first key that moves it makes the demo wait.
- The calendar in it is the real component with invented results, not a picture that would grow old.

The price: a puzzle that is like a demo's group fails a unit test, and it is the demo that has to change.

## What would change our mind

- Players who skip it and then ask what `¡Casi!` means.
- Rules that no longer fit in 75 seconds.
