---

paths:

- "src/components/{ResultsCalendar,ProgressMark,PuzzleLink,ListLink,DaySwitch,calendarKeys,archiveKeys,useArchiveScroll,useResults}*"
- "src/routes/{archivo,ninos.dias}.tsx"
- "src/game/{archive,calendar,progress}*"

---

# Results calendar and archive

What they do, key by key: [calendar](../skills/verify-conexiones/features/calendar.md) and [archive](../skills/verify-conexiones/features/persistence-archive.md). The archive and the kids section's `Días` share the calendar, so look at both.

- **Marks:** each result has a shape of its own, each type keeps its place in the day, and each day says all of it in words. Nothing leaves its day from 320 px up.
- **Rows and titles:** no text breaks or collides from 320 px up, with a three-digit number and a theme's icon. A status that does not fit drops, whole, to a second line; so do the filter chips.
- **The list** shows the calendar's month by day, newest first, each day a heading and a list in the order of `puzzlesOn`. It opens on the month of the latest open puzzle or, from an older puzzle, on that one's (`ListLink`). Filters stay in the month; `Aleatorio` picks from every month.
- **Scrolling** (`useArchiveScroll`): the archive opens with today's block in sight, in one go and without moving the focus. It never scrolls for an animation: a puzzle shrinks into its day or, when that is not whole in sight, into its row, or the pages fade. A change of month slides the days and scrolls nothing; a change of filter does neither. Back, forward and a reload find the page where the player left it.
- **Keys:** the days are one stop of `Tab`, and so is the list ([record 22](../../docs/adr/0022-the-calendar-is-a-grid-with-one-stop-of-tab.md), [record 25](../../docs/adr/0025-the-archives-list-is-one-stop-of-tab.md)). A locked or empty day takes the focus, opens nothing and says why. The focus is never lost, also when a filter, midnight or a reset takes away what had it.
- **Quick taps:** a month button counts from the month asked for last (`router.latestLocation`), not from the one in sight.
- **Late results:** the calendar and the list wait for no download. An unknown result says `Por cargar`, and no row moves when it comes or fails.
- They read what is saved with `useResults`, which knows of a reset, and show nothing of a locked puzzle but its type and theme.

Checks: `contrast.test.ts`; `pnpm smoke days` (what is listed, locks), `play` (filters), `looks` (layout), `a11y` (keys, also in WebKit), `months` (late results), `menu` (after a reset), `changes` (months that slide), `kids`.
