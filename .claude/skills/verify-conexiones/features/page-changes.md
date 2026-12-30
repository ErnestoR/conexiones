# From one page to the next

A page turns into the next with the browser's view transitions, in a third of a second. Why it is done this way: [record 26](../../../../docs/adr/0026-the-first-tap-ends-the-animation-between-pages.md).

## Sub-features

- **Open and close:** a day of either calendar, or a row of the archive, grows into its puzzle. The back button shrinks it into the same one, also after a look at the day's other puzzles. `Archivo` and `Días`, in the top bar and on the end screen, shrink it into its day in the calendar, which opens on its month; where that day is not whole in sight, into its row in the list. The page never scrolls for this, so today's rows are in sight as always.
- **Slide:** between a day's puzzles the board leaves to one side and the new one comes from the other, by the order of the row. The title, the date, the row and the top bar stay; the number, the mark next to it and the last word of the instruction turn into the new ones, and the frame of the current type moves over.
- **Fade:** every other change of page, and a list where neither the day nor the row is in sight. Another month or filter is no change of page.
- **None:** under reduced motion, after a swipe back that the browser has animated, and in browsers without `:active-view-transition-type`.
- **The player goes on:** the first tap or key ends the animation and is not lost.

## How to get to it (user POV)

Tap a day in `Archivo` and go back; tap the types above the board; tap `Hoy`, `Archivo` or `Niños`.

## Driving it with Playwright

`pnpm smoke changes`, each journey in Chromium and WebKit at once:

- `recordChanges` runs in the page and writes down every animation: its type, where each named part is at its start and its end, and for how long the page stood still. With `window.hold` it stops at the start until something ends it, so that a tap in the middle is not a race.
- `openAndCloseJourney` compares the box with the day, the row and the page, and the scroll and the focus after going back. `closeByLinkJourney` does so for every link to a list, at the height that Safari leaves on an iPhone: into the day late in a month, into the row early in it, and a fade from an older puzzle. `slideJourney` wants the side of the boards and a title that stays. `goOnJourney` taps and types in a held animation, with a mouse and with a finger, and taps through the types without waiting. `otherChangesJourney` has the fades, the cases without any, and a month that is on its way.
- Every other part runs with these animations too, unless its context asks for `reducedMotion: "reduce"`.

## Gotchas

- **A screenshot of WebKit leaves the new page out of a running transition,** and shows a page that fades to nothing. Its video (`recordVideo`) shows what a player sees. Chromium's screenshots are right.
- To look at one moment, pause what `document.getAnimations()` has with a `pseudoElement` that starts with `::view-transition` and set its `currentTime`.
- Two elements with the same `view-transition-name` stop the animation, and nothing else tells: `ready` rejects with `InvalidStateError`, and `change()` in the smoke test fails.
- A new dialog needs a name of its own and the class `dialog` (see `Tutorial.tsx`), or the page moves over it.
- Playwright cannot swipe back as a finger does on an iPhone: the test only pretends that the browser said so. Firefox is not tested.
