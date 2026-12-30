# The puzzles of a month

What is in the puzzles comes in a file a month, and its kids puzzles in another. A page asks for its own month's before its scripts are here, and the service worker gets the rest afterwards. Every page knows the number, day, type and theme of all puzzles from the start, so calendars, locks and `Aleatorio` wait for nothing. Why: [record 23](../../../../docs/adr/0023-a-page-loads-only-the-month-that-it-shows.md).

## Sub-features

- **On its way:** a link to another month stays on the page where it is, for a second at most; then the page opens with the grey placeholder.
- **It does not arrive:** `No pudimos cargar el rompecabezas` with `Reintentar`, never an empty board. What was played is still there afterwards.
- **It is gone,** because a newer deploy took the file away: the page loads itself again on the same puzzle, once for each version in a tab.
- **Results:** the calendar and the archive's list are there at once, also on a connection that hangs. They need the puzzles of a month only to tell how the ones that were played went. Until then those say `Por cargar`. If it fails, a message with `Reintentar` says so at the end of the page, and stays at the bottom of the screen until then. With little room, under 22 rem of height or 20 of width, only its title and button are seen; on a screen under 22 rem of height and 26 of width, such as a small phone on its side at 200 %, it is only at the end. When it goes with the focus on its button, the focus goes back to the list, on the last row that had it, or to the title after a tap and in `Días`. No row of the list moves, neither then nor when the results arrive.
- **The last day of a month:** the page also gets the next month, so that midnight needs no network.

## How to get to it (user POV)

Open the site for the first time and lose the connection before the board appears, or open a puzzle of another month from `Archivo` without a connection and without offline play (a private window).

## Driving it with Playwright

`pnpm smoke months`, always without the service worker, which would have every month:

- `askedMonths(pages)` lists the month files that a page has asked for, from the log of `servePages`. `ownMonthJourney` wants exactly one on every kind of page, with the scripts and the stylesheet held back, and again in WebKit, which downloads a preloaded file twice; there only the scripts are held back, because the script in the head waits for the stylesheet.
- `monthLostJourney` drops the file (`page.route(...).abort()`), tries again with the keyboard, and writes `month-lost.png` and `month-lost-dark.png`, which show no puzzle.
- `monthRemovedJourney` opens an earlier deploy (`earlierSite`: the same build with other names for two files) and then serves this one. At the end the two take turns, and neither has the month.
- `monthEndJourney` takes the network away seconds before a month begins. `slowMonthJourney` holds a month back and follows the focus through the calendar, the archive and a link, and lets a connection hang until the page gives up (30 s, on a fake clock); it saves `results-lost.png`. `stillRowsJourney` compares the place of every row before and after, on narrow screens and with large letters.

## Gotchas

- A month that has arrived stays for as long as the page does. To see the wait again, load the page again.
- A page that is out of date and has a board does not reload for this; that is the [update](./offline.md) of an open page.
