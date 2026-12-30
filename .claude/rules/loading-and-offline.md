---

paths:

- "src/offline/**"
- "src/{headDownloads,router}*"
- "src/routes/__root.tsx"
- "src/data/{months,puzzles}.ts"
- "src/components/{useMonth,WithPuzzles,LoadFailed}*"
- "scripts/{build-offline,build-pictogram-font,chunks,first-board,pages-server,puzzle-plugin}*"
- "vite.config.ts"
- "public/**"

---

# Downloads, offline play and updates

What it does: [months](../skills/verify-conexiones/features/months.md), [offline](../skills/verify-conexiones/features/offline.md). Why: records [9](../../docs/adr/0009-offline-play-asks-for-the-newest-deploy-first.md), [20](../../docs/adr/0020-an-update-downloads-only-what-changed.md) and [23](../../docs/adr/0023-a-page-loads-only-the-month-that-it-shows.md).

## The first board

- What a page needs before its board stays under `LIMITS` in `scripts/first-board.ts`, or `pnpm build` fails. Do not raise a limit to get past it. More months of puzzles never make anybody wait longer.
- Every route is in the main script: no code comes later. The game downloads neither `zod` (saves use `zod/mini`) nor `puzzleFile.ts`.
- A page asks for its own month, once, with `fetch` in its head (WebKit downloads a preloaded file twice), and for no other; the service worker gets the rest later. On the last day of a month it also gets the next one, so midnight needs no network.
- A month that does not arrive never leaves an empty board: `Reintentar`, and one reload for each version in a tab if a newer deploy took the file away.

## The service worker

- **Never rename or delete `sw.js`.** To retire it, set `OFFLINE_PLAY` to false in `switch.ts` and deploy.
- Every launch, coming back to an open app included, asks for `release.json` first, waits at most `LAUNCH_WAIT_MS`, and shows a new deploy at once.
- A release is played from the device only when all its files are there and match their hashes. Files of two releases never mix, and a device never goes back to an older build.
- An old page reloads itself only while the player has not touched it since it came into view and has no tile selected (`reloadGate`).
- After one visit every page works without a network: whatever a page loads has to be in `release.json`. The puzzles' own HTML pages are not; the shell, `404.html`, opens them.
- An update downloads only what changed: libraries, months and pictures have files of their own. `page.ts` stays in the main script, which names all the others, so its name tells that a page is old.
- Our caches start with `conexiones-`. Touch no other cache of the origin.

Checks: `pnpm build`, `pnpm smoke months` and `offline`, which deploys a second build.
