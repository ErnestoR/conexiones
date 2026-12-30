# 24. Visits and games are counted, by a small sender of our own

2026-12-29 · [PR 59](https://github.com/ErnestoR/conexiones/pull/59)

## Decision

The site counts with [GoatCounter](https://www.goatcounter.com), without loading its script: [src/metrics/](../../src/metrics/counts.ts) calls its [documented address](https://www.goatcounter.com/help/pixel). It counts visits to `/`, `/archivo` (with the calendar) and `/rompecabezas` (any puzzle's own page), and `play`, the visits in which somebody played. For each type (`easy`, `medium`, `hard`, `pictogram`) it counts the puzzles `-started`, `-won`, `-lost` and, with a tip or more, `-tips`; the first two results say how many tips, `tips-0` to `tips-3`, in the place of GoatCounter's referrer.

The kids section is not counted at all. The page `Privacidad`, in the menu, says all of this to the player, with the switch that leaves the device out; GoatCounter's `#toggle-goatcounter` does the same. That page is not counted.

## Why

- The owner wanted to know how many people play, which types, and how often each is lost or needs tips: few names, and none says who played or which puzzle.
- GoatCounter's script is 3.3 KB of somebody else's code, and sends the size of the screen and the URL's query. Its pinned version counts an event once a visit, up to 8 hours, so a second easy puzzle would be lost. Ours is 1.2 KB and asks for every one (`ns`, which their table does not list; it is what their newest script sends for `no_session`).
- Nothing is kept on the device to count, no cookie either, so there is nothing to ask consent for: the saved game says whether a puzzle was counted. GoatCounter tells visits apart by network address and browser, which [it says](https://www.goatcounter.com/help/privacy) it holds for 8 hours at most.
- The switch is there because an installed app on an iPhone has no address bar, and shares nothing with Safari. It was first a box at the end of the rules. The owner wanted the explanation next to it, and that is too long for the rules or the menu, so it has a page ([PR 56](https://github.com/ErnestoR/conexiones/pull/56)).

The price:

- Ad blockers and games without a network are missing from the numbers, and a puzzle counts again once its save is gone.
- Two people with the same model of phone on one Wi-Fi have the same network address and browser, so they can count as one visit, in the pages and in `play`.
- If `ns` stops working, nothing says so: a second start or result of the same type within about 8 hours is no longer counted.

## What would change our mind

- Questions that need to follow one player over time: that takes an identifier, and consent.
- GoatCounter changing its address or its terms.
