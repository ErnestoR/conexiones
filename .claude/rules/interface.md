---

paths:

- "src/components/**"
- "src/routes/**"
- "src/styles.css"
- "src/pageChanges.css"

---

# What players see

What each part does, and how to drive it, is in its page in [`verify-conexiones/features/`](../skills/verify-conexiones/features/README.md).

**Every change holds** from 320 px up, with letters at 200 %, in light and dark, with the keyboard alone, with a screen reader and under reduced motion. The page never scrolls sideways, and no word breaks. What takes the taps of a button is at least 40 px tall, also where its box is lower (`after:-inset-y-…`), and so in the top bar, but for the title.

- **Text** is neutral Latin American Spanish with its accents. `pnpm smoke` looks for the fixed texts: search `scripts/smoke/` and the feature pages before you change one. The entries are `palabras`; on a pictogram puzzle `pictogramas` or `imágenes`, and in the kids section `dibujos`; a text about no puzzle in particular fits both.
- **Dark mode** is `dark:`, never `prefers-color-scheme`, because the player can choose it.
- **Color** never says something alone. New marks and colors go into `contrast.test.ts` (3:1, text 4.5:1).
- **Motion** uses only transforms and opacity, takes its times from `motion.ts`, and is skipped under `prefers-reduced-motion`.
- **From page to page** (`pageChange.ts` decides, `pageChanges.ts` and its CSS animate; [record 26](../../docs/adr/0026-the-first-tap-ends-the-animation-between-pages.md)): 350 ms at most, and the game never waits. The first tap or key ends it and still counts. Two elements never share a `view-transition-name`; a new dialog needs one of its own and the class `dialog`. Film it in WebKit too: its screenshots are wrong here.
- **A word's size** comes from CSS (`measureEntry`), never from measuring the page, which is prerendered.

## Keyboard and screen readers

Why: [record 19](../../docs/adr/0019-the-board-is-buttons-and-no-press-drops-the-focus.md).

- No press loses the focus. A control that can stop working uses `pressable` (`aria-disabled`), never `disabled`; what goes away with the focus on it passes it on; a new page gives it to its heading (`usePageFocus`).
- No letter is a shortcut. Safari's `Tab` skips buttons, so the arrows have to reach everything on a board, calendar or list.
- Every stop shows the one ring (`FOCUS_CLASS`, `styles.css`), whole. A control that is off is dimmed by its colors, never by `opacity`, which would fade the ring. A tap does not show it.
- A dialog is a `<dialog>` opened with `openModal`. `Escape` does what its close button does, and the focus goes back to what opened it.
- What happens is read out once: a guess by the one region in `Game` (`guessHeard`), a tip by its list. Toasts over the page are silent. A live region is there before it has something to say, and inside the dialog when one is open.
- Add a new screen to `mainScreens` in `scripts/smoke/a11y.ts`, for the axe scan and the ring, then try it with the keyboard and look at what is read out: a machine finds only some of the problems.

## When something breaks

What it does: [errors](../skills/verify-conexiones/features/errors.md). Why: [record 28](../../docs/adr/0028-an-error-takes-away-only-its-own-part.md).

- What opens over the page goes in `OverPage`, what nobody would miss in `Part` or `quietly`, so that the board stays. `ErrorPage` uses nothing of the page, the router or the network.
- Nothing loads again by itself, erases a save or sends an error.

## Pages

- Every page links to `Hoy` and `Archivo`, in the kids section to `Hoy` and `Días`: the installed app has no browser buttons. The top bar is one line at 320 px; what does not fit drops whole to a second one.
- Nothing is under the notch or the home indicator: full-screen layers use `safe-p-*`, fixed elements add `env(safe-area-inset-*)`.
- A setting goes in the menu. A new route does not count visits until someone adds it to `src/metrics/counts.ts`.
