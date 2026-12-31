# Kids section

One easy puzzle a day for children (`"audience": "kids"` in `puzzles/NNN.json`), in a section of its own behind the child's face next to the title. Why it is apart: [record 17](../../../../docs/adr/0017-the-kids-section-shares-only-the-board.md).

## Sub-features

- The icon, `Niños`, is on every page. Inside the section it stands on an amber disc and the links of the bar are `Hoy` (`/ninos`) and `Días` (`/ninos/dias`). The title leads back to the ordinary game. The [menu](./menu.md), last in the bar, has the same settings as there, but no `Borrar progreso`.
- `/ninos`: the day's puzzle. A day without one shows the latest and says so; after the last one it says that there are no new ones for now. At midnight it offers the new one and leaves the board alone.
- `/ninos/dias`: the [calendar](./calendar.md) with one large mark a day. An open day is a link, a locked one is not. It goes from the first month with a kids puzzle to the last, and no further.
- `/ninos/<id>`: one puzzle, or the day it opens. `/rompecabezas/<id>` of a kids puzzle moves here; `/ninos/<id>` of an ordinary one says that it does not exist.
- The game is the ordinary one without the difficulty, the day switch, the stats and `Siguiente`; the end screen offers `Otros días`. The shared text starts `Conexiones para niños · 4 de diciembre` and ends with the section's URL.
- It has a [tutorial](./tutorial.md) of its own.
- Nothing in it changes `conexiones:stats`.

## How to get to it (user POV)

Tap the face next to `Conexiones`.

## Driving it with Playwright

- The icon is `getByRole("banner").getByRole("link", { name: "Niños", exact: true })`, with `aria-current="page"` inside the section.
- `pnpm smoke kids` builds a second site in `dist/kids-<port>`, from a copy of the repo with four invented kids puzzles in the place of the real ones and two ordinary ones that open much later (`openKidsSite`), so its screenshots spoil nothing. The real ones are opened by `wordFitJourney`, `lockedJourney` and `offlineJourney`.
- `expectInKids(page, when)` asserts that every link but the title stays in the section, that the icon is marked and that no difficulty shows; `expectOutsideKids`, that only the icon leads there. Call one of them on every page that a change touches.
- `kidsPage(browser, day, { width, dark, saved })` opens the site at noon of a day with saves of your choice.

## Gotchas

- `playable` in `scripts/smoke/shared/puzzles.ts` has only the ordinary puzzles; `everyPlayable` has both, and `pathOf(p)` says where one opens.
- The shell (`404.html`) is built with the ordinary links. `Header` draws the kids ones once React has taken over.
