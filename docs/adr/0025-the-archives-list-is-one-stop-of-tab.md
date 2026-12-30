# 25. The archive's list is one stop of `Tab`

2026-12-30 · [PR #62](https://github.com/ErnestoR/conexiones/pull/62)

## Decision

The arrows go through the whole archive: from the [calendar](./0022-the-calendar-is-a-grid-with-one-stop-of-tab.md) down to the filters, from there into the list, and back up.

- The list is one stop of `Tab`, on the last puzzle that had the focus, or else the first one, which is today's. It is still a list of links under headings, without a role of its own.
- Up and down go from puzzle to puzzle, over the titles of the days. `Page Up` and `Page Down` go to the first puzzle of the day above or below.
- Left and right do nothing in the list.
- When a month's results do not arrive, the message that says so stays at the bottom of the screen, over the page.

## Why

- At the end of a month the list was more than 90 stops, and nothing came after it.
- `Page Up` and `Page Down` are the big step in the calendar too, and in WAI-ARIA's feed, from article to article. Right goes to the next day in the calendar right above; in a list that starts with the newest day it would have to go the other way, or go up.
- A list box or a grid would hide the headings and the links from a screen reader, which has its own keys to go from one to the next.
- The message was between the calendar and the list, and pushed the list down when it came, under a finger that was on its way to a puzzle.

## What would change our mind

- Keyboard players who look for a puzzle with `Tab` and do not find the arrows.
- Rows with a second link or button in them: then a grid fits better.
