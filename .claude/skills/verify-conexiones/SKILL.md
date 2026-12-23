---

name: verify-conexiones
description: Drive the Conexiones web game (TanStack Start static site, served under /conexiones/) the way a player does and capture proof. Use after any change to the game, routes, puzzle loading or build output, when a task says "verify", "prove it works" or "screenshot", or when pstack's prove-it-works principle applies.
---

# Verify Conexiones

Conexiones is a static site. There is no backend: the production build in `dist/client` is the real artifact, served by GitHub Pages under `/conexiones/` with `404.html` as the SPA fallback. Verification runs against that build, never only against `pnpm dev`.

## Launch

```sh
pnpm install
pnpm exec playwright install chromium-headless-shell   # once per machine
pnpm build                                              # writes dist/client, ends with "[prerender] Prerendered N pages"
```

Ready means `dist/client/index.html`, `dist/client/404.html`, `dist/client/archivo/index.html` and one `dist/client/rompecabezas/<id>/index.html` per file in `puzzles/` exist.

`pnpm smoke` starts its own static server on port 4173 (override with `PORT=...`) that mimics GitHub Pages, runs the journeys below, and stops the server. Nothing stays running. For manual poking, `pnpm preview` serves the build at http://localhost:4173/conexiones/.

## Doctor

Run these before trusting any result:

```sh
pnpm check                        # typecheck, lint, unit tests, puzzle validation
ls dist/client/rompecabezas       # one folder per puzzle id
lsof -i :4173                     # must be empty before `pnpm smoke`; kill only a process you started
```

## Drive

`scripts/smoke.ts` is the harness: a Playwright script with a Pages-like server. Handles that are stable:

- Board: `getByLabel("Tablero")`, tiles are `getByRole("button", { name: "<Word>", exact: true })` inside it. Names are the stored word (`Bolígrafo`), not the uppercase rendering.
- Controls: `getByRole("button", { name: "Enviar" | "Mezclar" | "Deseleccionar todo" })`.
- Mistakes: `getByLabel("<n> de 4")` on the dots.
- Toasts: `getByText("¡Casi!")`, `getByText("Ya lo intentaste")`, `getByText("Resultado copiado")`.
- Solved bars show the group category (`getByText("Para escribir")`).
- End screen: `getByRole("dialog")`, its `pre` holds the emoji grid, the list below shows each group's explanation.
- Routes: `/conexiones/` (daily, client-only), `/conexiones/rompecabezas/<id>`, `/conexiones/archivo`. Append `?spa` to any URL on the smoke server to force the `404.html` fallback path.

Puzzle `902` (a development placeholder) is the fixture the journeys use: yellow group `Pluma, Marcador, Tiza, Bolígrafo`, green `Nuez, Almendra, Maní, Pistacho`, blue `Caperucita, Pinocho, Cenicienta, Rapunzel`, purple `Pepino, Colmo, Palmada, Alfabeto`. If the placeholders are deleted, point the script at another puzzle's words.

Add a journey by extending `scripts/smoke.ts`; keep each step asserting on what a player sees.

## Evidence

- `pnpm smoke` prints one `✔` line per journey and `✔ smoke passed`. A failure throws with the failing assertion and the page error.
- The mid-game screenshot lands at `.context/tmp/smoke.png` (override with `SCREENSHOT=path`). For a report, copy it to `.context/` and embed it.
- Persistence is proven by reloading and re-asserting, not by reading localStorage directly. Share text is proven from the end screen's emoji grid.
- Standards: exercise the real player path (click tiles, press Enviar); capture the action and the resulting state; never pass by weakening an assertion.

## Cleanup

`pnpm smoke` closes the browser and server in a `finally` block. If a run is interrupted, kill only the `node scripts/smoke.ts` process you started (`lsof -i :4173` shows its pid). Screenshots are evidence: leave them in `.context/`.

## Helpers

- `scripts/smoke.ts` (run with `pnpm smoke`): server + journeys + screenshot.
- `scripts/validate-puzzles.ts` (run with `pnpm validate:puzzles`): data rules for `puzzles/*.json`.

See [features/README.md](./features/README.md) for the feature map.
