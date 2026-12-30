# Keyboard and screen readers

The same page for everybody, playable without a mouse and without seeing it. The aim is WCAG 2.2 AA. Why it works as it does: [record 19](../../../../docs/adr/0019-the-board-is-buttons-and-no-press-drops-the-focus.md).

## Sub-features

- **Keys.** The arrows move around the board without going past its edges, and down from the last row to `Enviar`, once four tiles are selected, or else to `Pista`. Left and right go along the buttons, and up goes back to the board. `Space` or `Enter` presses. While the game is on, the first arrow goes to the first tile if the focus is nowhere, on the heading or back on `¿Cómo se juega?`, and no dialog is open. A click on a tile gives it the focus, without the ring, so the arrows go on from there. After the game the arrows scroll the page. `Tab` stops at every tile and button that can be pressed. An arrow with `Alt`, `Ctrl`, `Cmd` or `Shift` belongs to the browser. The [results calendar](./calendar.md) and [the archive's list](./persistence-archive.md) have keys of their own.
- **Skipping.** The first stop of every page is `Saltar al contenido`, out of sight until it has the focus. It leads to the first tile or, without a board, to the heading.
- **Dialogs.** The tutorial with the rules, the end screen, and the question before the progress is erased are modal `<dialog>`s, opened with `openModal`, which also keeps the page behind from moving sideways where the scrollbar takes up room. `Escape` closes them. The focus goes back to `¿Cómo se juega?`, to the heading after a tutorial that opened by itself, to `Ver resultado`, or to `Menú`. After a win, an end screen that comes due while the tutorial is open waits for it to close; after a loss it does not open by itself then.
- **The menu.** `Enter`, `Space` or a tap on `Menú` opens it with the focus on the first item. The arrows go around it, `Home` and `End` to its ends; `Space` or `Enter` chooses, and it stays open; `Privacidad` opens its page and leaves the focus on the button, as a link of the top bar does. `Escape` and `Tab` close it and leave the focus on the button, from where an arrow finds the board. No arrow reaches the board while it is open.
- **Where the focus stays.** On the button that was pressed, after a guess, a group, a tip or a shuffle; on `Enviar` through a loss until the end screen opens. A tile that goes away with the focus on it, which happens with a screen reader, passes it to the tile that takes its place.
- **From page to page.** To the heading of what opened, and on the way back to the link that led there. A link of the top bar keeps it, and the title of the new page is read out.
- **What is read out.** One hidden `status` in the game says each result once: `¡Casi! Errores restantes: 3.`, `No es un grupo. Errores restantes: 2.`, `Grupo resuelto: <categoría>. <las cuatro>.`, `Ya lo intentaste.`, `Tablero mezclado.`, `Solo puedes elegir cuatro.`, `Fin de la partida: …`. The tips are read by their own list. Toasts over the page are `aria-hidden`.
- **The ring.** 3 px, 2 px away from what it marks: a deep shade of the groups' blue in light mode, their purple in dark mode (`FOCUS_CLASS` in `levels.ts`). It lies on a shadow in the page's color, which is all it touches, also beside a selected tile or a solved bar. A heading has it closer; a dialog, the end screen's sound switch, and the menu with its items have it inside, because on a phone there is no room around them; a day of the calendar that opens nothing has it in the gap around its square, where the other days have theirs. Only for the keyboard: where the page itself gives the focus, on a heading, in the menu or in a dialog, it waits for a key (`useLastInput`), because the browser alone would show it at once. A shortcut, or a modifier alone, is not such a key; `Option` + `Tab` is. In forced colors it has the system's color. Selected text has the same two hues.
- **The rule in the help.** `Con el teclado: …` is the last of the written rules, only on a device with a mouse or a trackpad (`any-pointer: fine`).

## How to get to it (user POV)

Press `Tab` on any page.

## Driving it with Playwright

`pnpm smoke a11y`, on a build with invented puzzles (`openKidsSite`), so its failures and screenshots spoil nothing.

- `arrowTo(page, name)` and `arrowToButton(page, /^Enviar$/)` press only arrows; `pickByKeyboard` selects four and goes down to `Enviar`. `untilFocusOn(locator, when)` waits for the focus.
- `recordHeard`, an init script, collects what appears in the live regions that a screen reader can reach: not hidden, not inert, not behind a modal dialog. `expectHeard(page, texts, when)` wants exactly those texts, each once.
- `ringNow(page)` says whether what has the focus has our ring, `none`, or what is wrong with it. WebKit shows no ring on what a script focuses after a click: press a key first, or `focus({ focusVisible: true })`.
- `mainScreens` is the list of screens that `focusRingJourney` and `axeJourney` go through, at 320 px in light and 1280 px in dark mode. Add a new screen there.
- `largeLettersJourney` goes with the arrows from the board to the buttons under it and back while large letters put them on several lines, on words, pictograms and kids puzzles, and looks at the ring of each.
- `arrowsJourney` plays with the arrows and no `Tab`, and `calendarKeysJourney` goes through the calendars, in Chromium and in WebKit, because Safari's `Tab` skips buttons and links by default and a click there focuses no button. `keyboardMenuJourney` goes through the menu in both. They need `playwright install webkit`; in CI only the `a11y` job installs it.
- For a second opinion, run the other journeys in WebKit from a throwaway copy: `Alt+Tab` instead of `Tab`, and no clipboard permissions.
- `scrollbarJourney` opens a Chromium of its own with scrollbars that take up room, which Playwright and macOS hide.
- `archiveKeysJourney` goes through [the archive's filters and list](./persistence-archive.md), also in WebKit.

## Gotchas

- axe reports some things as `incomplete`, which the journey ignores: the name of a glyph, and the contrast under the mark of a tip. `contrast.test.ts` and the names in the tests cover those.
- Under reduced motion the winning guess opens the end screen at once, so the last group is not read out by itself: the title of the dialog is.
- No test runs a real screen reader. What VoiceOver, TalkBack or NVDA make of it has to be heard.
