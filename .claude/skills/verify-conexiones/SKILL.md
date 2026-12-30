---

name: verify-conexiones
description: Drive the Conexiones web game (TanStack Start static site, served under /conexiones/) the way a player does and capture proof. Use after any change to the game, routes, puzzle loading or build output, when a task says "verify", "prove it works" or "screenshot", or when pstack's prove-it-works principle applies.
---

# Verify Conexiones

Conexiones is a static site. There is no backend: the production build in `dist/client` is the real artifact, served by GitHub Pages under `/conexiones/` with `404.html` as the SPA fallback. A service worker then keeps a copy of it on each device. Verification runs against that build, never only against `pnpm dev`.

## Launch

```sh
pnpm install
pnpm exec playwright install chromium-headless-shell webkit   # once per machine; WebKit is for `changes`, a few journeys of `a11y` and one of `months`
pnpm build                                              # builds the pictogram font subset, then writes dist/client, ends with "✔ release <id>: N files to play offline" and what the first board needs
```

Ready means `dist/client/index.html`, `dist/client/404.html`, `dist/client/sw.js`, `dist/client/release.json`, `dist/client/archivo/index.html` and one `dist/client/rompecabezas/<id>/index.html` per playable puzzle (`dist/client/ninos/<id>/index.html` for a kids one) exist (placeholders 900-999 get no page once a real puzzle exists).

`pnpm smoke` starts its own static server on port 4173 (override with `PORT=...`) that mimics GitHub Pages (`scripts/pages-server.ts`), runs the journeys below, and stops the server. Nothing stays running. `pnpm smoke play`, `loss`, `looks`, `days`, `months`, `changes`, `kids`, `menu`, `sound`, `tips`, `tutorial`, `a11y`, `metrics` or `offline` runs one part, so the parts can run side by side, each with its own `PORT`; `pnpm smoke --list` prints them as JSON. For manual poking, `pnpm preview` serves the build at http://localhost:4173/conexiones/. Set `VIDEO_DIR=<dir>` to also record a short WebM clip of a solve and a shuffle.

## Doctor

Run these before trusting any result:

```sh
pnpm check                        # typecheck, lint, unit tests, puzzle validation
ls dist/client/rompecabezas       # one folder per puzzle id
ls src/assets/pictograms          # font.css and noto-emoji-*.woff2, rebuilt by `pnpm build` from the pictogram puzzles and the tutorial
lsof -i :4173                     # another workspace's preview may hold it: run with PORT=<free port>, kill only a process you started
```

## Drive

`scripts/smoke.ts` is the harness: a Playwright script with a Pages-like server.

**Nobody may hear a test.** The computer it runs on is somebody's, and a win plays a sound. Open every browser with the helper, in throwaway scripts too, headless or with a window:

```ts
import { openBrowser } from "../../scripts/silent-browser.ts"; // from .context/tmp
const browser = await openBrowser("webkit"); // or "chromium", and Playwright's launch options
```

Never call `chromium.launch` or `webkit.launch`: Playwright mutes only a headless Chromium, so WebKit, and any browser with a window, plays aloud. In a browser that the helper cannot open, set `conexiones:sound` to `false` in localStorage before the page loads, and leave the switch alone. Check the sound by what the page schedules or by an offline render ([features/win-sound.md](./features/win-sound.md)); never play it, or `win-sound.wav`, aloud.

Handles that are stable:

- Board: `getByLabel("Tablero")`, tiles are `getByRole("button", { name: "<Word>", exact: true })` inside it. Names are the stored word (`Bolígrafo`), not the uppercase rendering. The selection is `getByRole("button", { pressed: true })`; a wrong guess keeps it (the fourth mistake clears it), so clear it (`Deseleccionar todo`) before the next guess.
- Controls: `getByRole("button", { name: "Enviar" | "Mezclar" | "Deseleccionar todo" })`.
- A control or a tile that cannot be pressed has `aria-disabled`, not `disabled` (it would lose the focus). Playwright's auto-wait, `isEnabled()` and `getByRole(..., { disabled: true })` know it; the CSS `:disabled` does not.
- Keyboard and screen readers: `pnpm smoke a11y`; see [features/accessibility.md](./features/accessibility.md) for the keys, where the focus goes, and how to read what is announced.
- Tips: `getByRole("button", { name: /^Pista,/ })` (`Pista, quedan 3`, `Pista, queda 1`, `Pista, no quedan`; keep the comma, a word can start with "pista"); the tips in sight are `getByRole("list", { name: "Pistas" }).getByRole("listitem")`; a marked tile holds `[data-tip-mark]`. See [features/tips.md](./features/tips.md).
- Tutorial: opens by itself over the first puzzle of somebody new, so it hides the board. `pnpm smoke` marks it as seen in every part but `tutorial`; in your own script set `conexiones:tutorial` and `conexiones:tutorial:kids` to `true` in localStorage before the page loads (see [features/tutorial.md](./features/tutorial.md)).
- Mistakes: `getByLabel("<n> de 4")` on the dots.
- Toasts: `getByText("¡Casi!", { exact: true })`, `getByText("Ya lo intentaste", { exact: true })`, `getByText("Resultado copiado")`. Exact, because a hidden `status` says the same with more in it (`¡Casi! Errores restantes: 3.`).
- Solved bars show the group category (`getByText("Para escribir")`); the newest bar is `board.locator("> div").first()` only for the first solve, bars stack in solve order above the tiles.
- Motion: moves are Web Animations with `id === "flip"`; `page.clock` (installed before navigating) pauses the game's timers while `document.getAnimations()` is paused at a chosen time for a screenshot. Durations come from `src/components/motion.ts`. A context with `reducedMotion: "reduce"` must create no `flip` animation and no `CSSAnimation`.
- Win: `[data-confetti]` mounts before the dialog; a loss never mounts it.
- Menu: `getByRole("button", { name: "Menú", exact: true })`, last in the top bar of every page, opens `getByRole("menu", { name: "Menú" })`; `openMenu(page)` in `scripts/smoke.ts` does it once the page works. Items: `menuitemcheckbox` `Sonido al ganar`, `menuitemradio` `Claro`, `Oscuro`, `Sistema`, and, but for the kids section, `menuitem` `Privacidad`, which opens that page, and `Borrar progreso`, which opens `getByRole("alertdialog")`. It stays open after a choice, over a shade that takes every tap outside, so close it (`Escape`) before you go on. See [features/menu.md](./features/menu.md).
- Light and dark: `colorScheme` of the context still decides, as long as `conexiones:appearance` is not saved. What the page shows is `data-mode` on `<html>`.
- Changes of page are animated: a page is whole and works from the first moment, but a screenshot taken right after a tap shows the middle of it, and in WebKit without the new page. Ask for `reducedMotion: "reduce"` when the animation is not the point; see [features/page-changes.md](./features/page-changes.md).

- Win sound: the menu's `Sonido al ganar` and, once the game is over, `getByRole("switch", { name: "Sonido al ganar" })` in the dialog. No test browser can be heard, so assert on the Web Audio calls (`recordAudio` in `scripts/smoke.ts`); see [features/win-sound.md](./features/win-sound.md).
- End screen: `getByRole("dialog")`, a modal `<dialog>` as large as the screen, with the panel as its first child (`> div`), so nothing behind it can be clicked and `Escape` closes it; after a loss it opens by itself only after `LOSS_END_SCREEN_MS`, so press `Ver resultado` or move a fake clock (see [features/end-screen.md](./features/end-screen.md)); the result grid is `getByRole("list", { name: "Intentos" })` with one `Intento n: ...` listitem per guess, the list below shows each group's explanation. The emoji grid exists only in the shared text (clipboard in headless Chromium; grant `clipboard-read` and `clipboard-write` on the context), whose second line is `Dificultad: <tier>`, followed by `Pistas usadas: <n>` when there were any.
- Tier meter: `getByRole("img", { name: "Dificultad: fácil|media|difícil", exact: true })` next to the puzzle heading, in the dialog, and in each archive row; `data-tier` names the tier, bars carry `data-lit`. On a pictogram puzzle the same `img` is named `Pictogramas` and holds an icon (an inline `svg`) instead of bars, `data-tier` still `medium`.
- Pictogram puzzles (`tiles: "pictogram"`): tiles are `getByRole("button", { name: labels[glyph], exact: true })` and their text is the glyph; no label text is visible on the board; the solved bar holds the glyphs in an `aria-hidden` span and the names in a `sr-only` one; the header and the dialog print `Pictogramas` beside the icon, and the dialog lists `glyph NAME` pairs; the shared text starts `Conexiones #id · Pictogramas`; the archive row shows the icon alone. The font is proven with `document.fonts.check` and the `FontFace` statuses (see [features/pictograms.md](./features/pictograms.md)).
- Themes: `getByRole("img", { name: "Tema: <nombre>", exact: true })` beside the meter on the page, in the dialog and in the archive row of a puzzle with a `theme`; `data-theme` holds the id (see [features/themes.md](./features/themes.md)).
- Days: `getByRole("navigation", { name: /^Rompecabezas del / })` holds one link per puzzle of the day (`Fácil, Sin jugar`), the one on the board with `aria-current`; a locked puzzle says `Se abre a la medianoche, al empezar el …` and has no `Tablero`; the calendar is `getByRole("grid", { name: "diciembre de 2026" })`, each day a cell whose name says it all, each result an `svg` with `data-result` (see [features/calendar.md](./features/calendar.md)).
- Clock: every context starts at noon of the last date with a puzzle, when all of them are open (`browser.newContext` in `scripts/smoke.ts`). A journey about another day sets its own time: `page.clock.setFixedTime` for a day, `page.clock.install({ time })` seconds before midnight to watch it pass. After a page was frozen for real, an installed clock fires every tick that it missed at once, and a browser only one: test a freeze with the browser's own timers, or with a paused clock and `page.clock.fastForward`, which fires one too.
- Archive: everything under the calendar is `getByRole("region", { name: "Rompecabezas abiertos" })`, and its rows are the `listitem`s in it, only those of the month in sight (`?mes=2026-12`; `archiveOf(puzzle)` in `scripts/smoke.ts` is the URL that lists a puzzle). Each day is a level 3 heading (`jueves 24 de diciembre Hoy`) and a list of the same name. It opens scrolled to today; the filter chips are buttons in `getByRole("group", { name: "Filtrar rompecabezas" })` (`Todos`, `Fácil`, `Media`, `Difícil`, `Pictogramas`, the active one has `aria-pressed="true"`) and drive `?dificultad=facil|media|dificil|pictogramas`.
- Kids section: `getByRole("banner").getByRole("link", { name: "Niños", exact: true })` opens it, with `aria-current="page"` while inside; headings name the day (`Rompecabezas de hoy`, `Rompecabezas del 4 de diciembre`) and results read `Resuelto`, `No salió`, `Sin terminar`, `Sin jugar`, `Cerrado` (see [features/kids.md](./features/kids.md)).
- Service worker: blocked in every part but `offline` (and the offline journeys of `kids` and `tutorial`), so a journey is a first visit; see [features/offline.md](./features/offline.md).
- Statistics: nothing counts at a local address. `pnpm smoke metrics` opens the build at the published one and catches what it sends; see [features/metrics.md](./features/metrics.md), and never let a test reach the counter.
- Routes: `/conexiones/` (daily, client-only), `/conexiones/ninos`, `/conexiones/ninos/<id>`, `/conexiones/ninos/dias`, `/conexiones/rompecabezas/<id>`, `/conexiones/archivo` (optionally `?mes=<month>` and `?dificultad=<slug>`), `/conexiones/privacidad`. To see an archive state without playing it, seed `conexiones:puzzle:<id>` in localStorage (`savedGame` in `scripts/smoke.ts`) and choose today with `page.clock.setFixedTime(noonOf(dayOf(puzzle.date)))`. Append `?spa` to any URL on the smoke server to force the `404.html` fallback path.

The script picks the first playable puzzle from `puzzles/` with the app's rule (`playablePuzzles` in `src/data/schema.ts`: placeholders 900-999 only while no real puzzle exists) and derives every word from its groups, so it keeps working when the real set lands or the placeholders are deleted. It also groups the playable puzzles by tier, so the archive-filter assertions and the per-tier header screenshots follow whatever `puzzles/` contains.

Add a journey by extending `scripts/smoke.ts`; keep each step asserting on what a player sees.

## Evidence

- `pnpm smoke` prints one `✔` line per journey and `✔ smoke passed`. A failure exits with 1 after logging what every open page showed (its accessibility tree) and, last, the journey, the assertion or page error and its stack. Puzzle texts are replaced by their place in the file, `‹#12 blue word 3›` (`scripts/spoilers.ts`), because CI logs are public: look the word up in `puzzles/`, and do not quote it in a pull request.
- Screenshots land in `EVIDENCE_DIR` (default `.context/tmp`): `solve-flight.png` (tiles halfway to the first row), `wrong-shake.png` (kept selection, shake, dot popping out), `smoke.png` (mid-game), `win-confetti.png`, `end-screen.png`, `archive-filter.png` (a filter chip active: `Pictogramas` when a pictogram puzzle exists), and `header-<tier>.png` plus `header-<tier>-dark.png` for each tier that has a puzzle, and `pictogram-board.png`, `pictogram-solved.png`, `pictogram-end.png` with `-dark` twins when a pictogram puzzle exists, `locked.png`, `archive-themes.png` and `theme-<id>.png` with `-dark` twins when a themed puzzle exists, `install-help.png` and `safe-area-end.png` (an invented puzzle, safe to share), `kids-<today|pictures|end|days>-<320|390>.png` with `-dark` twins (invented puzzles, safe to share), plus `tips-320-light.png` and `tips-320-dark.png` (three tips on the narrowest phone; they show a real group), `menu-<320|390>.png`, `erase-<320|390>.png` and `privacy-<320|390>.png` with `-dark` twins (invented puzzles or none, safe to share) and `win-sound.wav`, the sound as the build renders it. With `VIDEO_DIR` set, a WebM clip of a solve and a shuffle is written to that directory under a Playwright-generated name; the script prints the path. For a report, copy what you need to `.context/` and embed it.
- Persistence is proven by reloading and re-asserting, not by reading localStorage directly. The result grid is proven from the dialog's row labels and the shared text from the clipboard after `Compartir`.
- Standards: exercise the real player path (click tiles, press Enviar); capture the action and the resulting state; never pass by weakening an assertion.

## Screenshots in the pull request

A pull request that changes what players see shows it in its description, under `## What changed`: before and after where that helps, light and dark if they differ.

- **Only invented puzzles.** The repo is public and the owner plays the real ones. `pnpm smoke kids` leaves a site in `dist/kids-<PORT>/dist/client` whose last two ordinary puzzles, one of words and one of pictures, and all kids puzzles are invented; the others in it are real. Their boards are the two in `src/game/fixtures.ts`, and `src/data/demos.test.ts` fails when a group of theirs has the category or three entries of a real one. A board of your own needs the same check, and that no group shares its idea with a real one, which no test sees. For the "before", build `main` with the same invented files in its `puzzles/`.
- **Look at each image before you upload it.** It is public from then on and cannot really be taken back. No folders of this Mac, names or email addresses in an image, its file name or its alt text.
- Small files: a phone's 390 px, cut to what changed. The alt text says what is to be seen.

`gh` uploads them (`--attach`, in 2.106 and later), so no image goes into the repo. Write the description in `body.md`, beside the images, with Markdown links, in a table if there is a before and an after:

```md
|       | Before                                            | After                                               |
| ----- | ------------------------------------------------- | --------------------------------------------------- |
| Light | ![A thin line around the tile](./ring-before.png) | ![A thicker ring around the tile](./ring-after.png) |
```

In that folder, the first command uploads the files and puts their addresses in the links; the second makes them 300 px wide:

```sh
gh pr edit <number> --body-file body.md --attach ./ring-before.png --attach ./ring-after.png
gh pr view <number> --json body -q .body | perl -pe 's/!\[(.*?)\]\((\S+?)\)/<img width="300" alt="$1" src="$2">/g' | gh pr edit <number> --body-file -
```

`gh` does not see an `<img>` in `body.md`: it leaves that one broken and adds the image at the end. Then open the pull request's page and see that every image loads.

## In CI

- `.github/workflows/ci.yml` runs `pnpm check` and `pnpm build` once for each push to a pull request, and not at all while it conflicts with `main`: resolve that first. On `main` the deploy runs both. A pushed branch without a pull request runs nothing by itself; start this workflow with `gh workflow run ci.yml --ref <branch>`.
- `.github/workflows/full-tests.yml` runs on every pull request that changes more than Markdown (the generator's prompts count as code): one build, then a job for each part of `pnpm smoke --list` against it, and `pnpm -C tools/puzzle-pipeline check` in a job of its own. A part added to `PARTS` in `scripts/smoke.ts` gets its job without touching the workflow. It informs and does not block the merge.
- `.github/workflows/deploy.yml` calls that same workflow after a merge and publishes the build it tested only if everything passes ([why, and how to publish anyway](../../../docs/adr/0010-full-tests-block-the-deploy-not-the-merge.md)). A newer push to `main` cancels a deploy that is still building or testing, so a cancelled one with a newer deploy after it is not a failure. A deploy waits for the one before it, and fails with an error that says what to do if that takes 25 minutes ([when, and why](../../../docs/adr/0013-a-newer-push-replaces-a-deploy-until-it-publishes.md)).
- The runner draws text in Liberation Sans, as wide as Arial: over Android's Roboto, under San Francisco, which iPhones and a local run on a Mac use. A word can therefore pass in CI and fail locally; the local result is the stricter one.
- It uploads no screenshots, since they show puzzle words. To see a failure, build the branch and run that part locally, with `TZ=UTC` for one about dates.

## Cleanup

`pnpm smoke` closes the browser and server in a `finally` block. If a run is interrupted, kill only the `node scripts/smoke.ts` process you started (`lsof -i :<PORT>` shows its pid, 4173 unless overridden). Screenshots are evidence: leave them in `.context/`.

## Helpers

- `scripts/smoke.ts` (run with `pnpm smoke`): server + journeys + screenshots, plus an optional clip.
- `scripts/silent-browser.ts`: `openBrowser` opens Chromium or WebKit so that nobody hears it, and the page notices nothing. Chromium does not find the site's counter either. With `profile: <folder>` it returns a context that keeps what it stores there, as a phone does.
- `scripts/spoilers.ts`: replaces puzzle texts by their place in what the smoke test logs about a failure.
- `scripts/pages-server.ts`: a local GitHub Pages that can go down, get stuck or deploy another build.
- `scripts/validate-puzzles.ts` (run with `pnpm validate:puzzles`): data rules for `puzzles/*.json` (`src/data/puzzleFile.ts`, the same ones the generator holds its candidates to), and one puzzle of each type a day.
- `scripts/first-board.ts` (last step of `pnpm build`, or `node scripts/first-board.ts` on the build that is there): what a page needs before its first board, code, month and index, against its limits, and that no code comes after it.
- `scripts/schedule-puzzles.ts` (run with `pnpm schedule:puzzles`): prints every day's puzzles and what is missing; writes dates only when asked to (`--write`, or `37=2026-12-26`).

See [features/README.md](./features/README.md) for the feature map.
