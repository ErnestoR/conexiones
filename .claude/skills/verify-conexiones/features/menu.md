# Menu

The last button of the top bar, `Menú`, on every page of both sections. It holds the settings: the sound at a win, the colors of the page (`Apariencia`) and, in the ordinary game only, the way to the page `Privacidad` and `Borrar progreso`.

## Sub-features

- **The menu.** Every item has a flat icon in the color of its text. It opens under the button and stays open after a choice, to show what it does. `Escape`, `Tab`, a tap outside (which presses nothing) or on the button, and the browser's back button close it. With the keyboard: [accessibility.md](./accessibility.md).
- **`Sonido al ganar`.** The same setting as the switch of the end screen: [win-sound.md](./win-sound.md).
- **`Claro`, `Oscuro`, `Sistema`.** One of them is chosen, `Sistema` until the player says otherwise: it is the device's mode, also when that changes while the page is open. Saved as `conexiones:appearance`, for both sections, and every open tab follows. A script in the head of each page (`PAINT_FIRST` in `src/components/appearance.ts`) sets `data-mode` and `color-scheme` on `<html>`, and the one `<meta name="theme-color">`, before anything is drawn. `dark:` goes by `data-mode`.
- **`Privacidad`.** A page of its own, `/privacidad`: what stays on the device, what is counted and by whom, and the switch `Contar este dispositivo`. As with the links of the top bar, the focus stays there, on the menu's button, and the page's title is read out. What the switch does: [metrics.md](./metrics.md).
- **`Borrar progreso`.** Asks first, in an `alertdialog` that lists what goes, with the focus on `Cancelar`. It opens at its title, also when large letters make it taller than the screen, and for `TIP_GUARD_MS` its own `Borrar progreso` does nothing: on a phone held sideways it opens where the menu's item was, under the second tap of a double tap. As with `Pista`, that time is counted in ticks (`afterDoubleTap`), so a second tap that waited while the page was frozen does nothing either; `event.timeStamp` would not do, because Safari gives a tap the time at which it is handled. It deletes every `conexiones:puzzle:*` and `conexiones:stats`, of both sections; the tutorials that were seen, the sound, the colors and `skipgc`, a device that does not count, stay. Every open tab starts its puzzle again; the tab where it was done says `Progreso borrado`. Why nothing older comes back: [record 21](../../../../docs/adr/0021-erased-progress-is-counted-so-nothing-brings-it-back.md).

- **At the end of a game** the end screen waits for the menu and the question to close: [end-screen.md](./end-screen.md).
- **Small screens and large letters.** The menu is never wider than the screen nor ends below it: what does not fit scrolls, as `Borrar progreso` does on a phone held sideways.

## How to get to it (user POV)

Tap the three lines at the top right.

## Driving it with Playwright

`pnpm smoke menu`, on the build with invented puzzles (`openKidsSite`), so its screenshots, `menu-*.png`, `erase-*.png` and `privacy-*.png`, spoil nothing.

- The button is `getByRole("button", { name: "Menú", exact: true })`, the open menu `getByRole("menu", { name: "Menú" })`. In it are the `menuitemcheckbox` `Sonido al ganar`, the `menuitemradio`s `Claro`, `Oscuro` and `Sistema`, and the `menuitem`s `Privacidad` and `Borrar progreso`.
- `colorScheme` of the context decides the colors as long as `conexiones:appearance` is not saved. What the page shows is `data-mode` on `<html>`.
- `openMenu(page)`, `menu(page)`, `soundItem(page)`, `lookItem(page, "Oscuro")`; `openErase(page)` opens the question and returns it.
- `countSwitch(page)` is the switch of the page about privacy; `expectSwitch(page, on, when)` also looks at what is kept. The built page does not have it: it comes with the scripts.
- Flash: `recordFrames`, an init script, notes the page's color, `color-scheme` and `theme-color` before every frame, and `expectLook` fails if any of them was another one. `appearanceFirstPaintJourney` also holds back every script (`pages.sticks`), so it sees the page as the built HTML alone draws it.
- Mode of the device: `page.emulateMedia({ colorScheme })` while the page is open.
- Another tab: a second page of the same context. Only the page in front draws, so `bringToFront()` before `expectLook`.
- A tab that has not heard of the reset: `eraseJourney` stops its `storage`, `visibilitychange` and `pageshow` events, plays on in it, and expects that nothing is saved.
- Results after a reset: `eraseResultsJourney` erases in the archive, with `Días` open in another tab, while the month's puzzles are there, on their way and lost. Whoever shows results reads them with `useResults`, which knows of the reset.

## Gotchas

- Wait `GUARD_OVER_MS` after `openErase` before you press the button that erases, or nothing happens. With a paused clock, `page.clock.runFor(TIP_GUARD_MS)`; the focus on `Cancelar` needs it to move too. `page.clock.fastForward` is a page that was frozen: the time is gone, and the button still does nothing.
- Safari scrolls to the first focus of a dialog from a timer, to whatever has the focus by then. So `Cancelar` gets it one timer later. Chromium does not show this: `keyboardMenuJourney` checks it in WebKit.
- An open menu covers the page with a shade, so a click on anything else only closes it.
- After a reset the storage is not empty: `conexiones:resets` counts it, and each open puzzle saves its order again, without a guess.
- A save that you write into localStorage yourself needs `resets`, at least as high as `conexiones:resets`, or it is ignored.
- The phone's address bar, and how a phone wakes up a page, need a real phone.
