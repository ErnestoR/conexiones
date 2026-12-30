# 26. The first tap ends the animation between pages

2026-12-30 · [PR #64](https://github.com/ErnestoR/conexiones/pull/64)

## Decision

One page turns into the next with the browser's view transitions, started by our own function (`src/components/pageChanges.ts`), which takes the place of the router's `startViewTransition`. There is no room for a library: the code is at 168 of its 170 KB.

- The first tap or key ends the animation and does what it always does. A click that fell on the moving picture goes on to the link or button under it.
- The history entry of a puzzle remembers the day or the row that opened it, so going back shrinks the puzzle into the same one.
- A link from a puzzle to the archive or the kids section's days shrinks it into its day or, when that is not whole in sight, into its row in the list; without either, the pages fade. The list opens on that puzzle's month, and where it always does: it never scrolls for the animation.
- Between a day's puzzles the boards slide, and between two months of a calendar the days do, each in the place of its entry. Another filter, and `Archivo` tapped in the archive, change at once: the rows are what the player looks at.
- Nothing is animated after a swipe that the browser has animated itself, when the player asked for less motion, or in a browser without `:active-view-transition-type` (Safari before 18.2, Chrome before 125, Firefox before 147).

## Why

- While a transition runs, the browser gives every tap to the page as a whole, not to what is under it; in WebKit a finger's tap does not even make a click. For a third of a second the game would be deaf.
- The router has an option for this, `defaultViewTransition`, but it keeps the transition to itself, so nothing can end it. Whoever taps twice also gets an error that nobody catches, and in browsers without types every change fades, another filter of the archive included.
- The archive opens on today's rows, as the owner asked. On an iPhone in Safari that hides today's own day for the first weeks of a month. Scrolling less, to show the day, hid the rows instead: we tried it.

## What would change our mind

- Browsers that let taps through a running transition, or a router that hands it out.
- Safari on iPhones animating a swipe back and not saying so (`hasUAVisualTransition`): then going back would have to stay without an animation.
