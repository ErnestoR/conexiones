# 28. An error takes away only its own part of the page

2026-12-30 · [PR 67](https://github.com/ErnestoR/conexiones/pull/67)

## Decision

- **A part beside the board** has a boundary of its own (`Part`). What the player opened closes, and a notice says so (`OverPage`); the confetti, the sound and the counts go without a word; the top bar leaves its title, the archive's calendar a sentence.
- **After a tap, in a timer or in a promise** the page is still there, so the same notice opens over it, once for each error, and only if our own code was running: extensions fail on every page.
- **A page that breaks** is replaced by `ErrorPage`, under the top bar. If the document breaks, that page comes in one of its own.
- **The code does not arrive:** a few lines in the built page say it.
- **Nothing loads again by itself.** If the same error comes back after `Volver a cargar`, the page says so and offers the archive too. It never offers to erase anything.
- **No error is sent anywhere.** The tab keeps the last one, to know it again, until it is closed.

## Why

- Any error, even in one dialog, used to replace everything with a sentence in English and no way on.
- A reload by itself can go round for ever, and whoever is reading loses the page.
- To erase the progress could mend a broken save, but it cannot be undone, and an odd save no longer breaks a page ([0027](./0027-what-cannot-be-read-is-never-saved-over.md)).
- The site says that it sends nothing but counts ([0024](./0024-visits-and-games-are-counted-by-a-sender-of-our-own.md)). The price: the owner hears of an error only from a player.

## What would change our mind

Players who meet errors that nobody can find without a report.
