# 19. The board is buttons, and no press drops the focus

2026-12-29 · [PR #52](https://github.com/ErnestoR/conexiones/pull/52)

## Decision

The game can be played with the keyboard alone and read by a screen reader, with the same page for everybody.

- The tiles stay a group of 16 toggle buttons, each a stop of `Tab`. The arrows are a shortcut on top, on the board and the buttons under it.
- A control that stops working when it is pressed says `aria-disabled`; it is not `disabled`.
- Results are read out by one hidden region, with the mistakes left in the same sentence. The toasts say nothing over the page.
- The end screen is a modal `<dialog>` that takes the focus when it opens, also after the 20 seconds of a loss, and closes with `Escape`.

## Why

- An ARIA grid with one stop of `Tab` would be shorter to walk. It also makes a screen reader hand its arrow keys to the page, and `Tab` stop working as people expect. Buttons need no explaining.
- A browser takes the focus from a `disabled` button, so after every `Enviar` the keyboard was back at the top of the page.
- `¡Casi!`, the dots and the bar each spoke for themselves, over one another. The toast is gone in 1.8 s.
- The end screen left the focus alone before because the change that made it wait was kept small, not because somebody wanted that. What it asked for still holds: nothing moves the focus or the page before it opens.

The price: `aria-disabled` stops nothing by itself, so the click has to be guarded too (`pressable` does both).

## What would change our mind

- Players with a screen reader who find 16 stops too many, or miss rows and columns.
