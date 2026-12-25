# 17. The kids section shares only the board

2026-12-25

## Decision

The [kids puzzles](./0016-kids-puzzles-are-a-series-of-their-own.md) have a section of their own, `/ninos`, behind an icon next to the title. It has its own today, calendar and links. The title is the only way out of it, and the icon the only way in.

- A kids game is saved like any other, but never counted: no stats, no streak.
- A kids puzzle is named by its day, not by its number, on the page and in the shared text.
- The game is the same component for both, and asks the puzzle whom it is for.

## Why

- The user asked for the two to be apart, because people share a phone: a child's loss must not break somebody else's streak, and a child should not end up in a puzzle that is too hard.
- `puzzles` has only the ordinary ones. What reads it, such as the archive or `Aleatorio`, cannot show a kids puzzle by mistake.
- The numbers are shared with the other puzzles, so in the section they would jump. There is one a day, so the day is enough.
- Turned down: a filter in the archive, which would mix the two again.

The price: nobody sees how many kids puzzles they have won, except by looking at the calendar. If they are to count later, the saves have all it takes.

## What would change our mind

- Children who ask for a streak.
- More than one kids puzzle a day.
