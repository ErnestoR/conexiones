# Conexiones

A Spanish-language version of the NYT word game Connections, built so two players can play the same daily puzzle and compare results. Static site, deployed to GitHub Pages at https://ernestor.github.io/conexiones/ under the base path `/conexiones/`.

## Stack

- TanStack Start (React 19, TypeScript) with TanStack Router, built with Vite. Every route is prerendered to static HTML and the client takes over; there is no server at runtime.
- Tailwind CSS v4. Dark mode follows `prefers-color-scheme`. Mobile first.
- Vitest for tests, Biome for lint and format, pnpm for packages.

## Commands

| Command                       | What it does                                                       |
| ----------------------------- | ------------------------------------------------------------------ |
| `pnpm dev`                    | Dev server at http://localhost:3000                                |
| `pnpm typecheck`              | `tsc --noEmit`                                                     |
| `pnpm lint` / `pnpm lint:fix` | Biome check (format + lint), optionally with fixes                 |
| `pnpm test`                   | Vitest, single run                                                 |
| `pnpm validate:puzzles`       | Puzzle data checks (the test suite runs the same validator)        |
| `pnpm check`                  | typecheck + lint + test. Run it before every commit.               |
| `pnpm build`                  | Static build to `dist/client`                                      |
| `pnpm preview`                | Serve the production build locally at the `/conexiones/` base path |

## Layout

```
puzzles/NNN.json      one puzzle per file, zero-padded 3-digit name (001.json, 002.json, ...)
src/
  router.tsx          getRouter(); the basepath comes from Vite's `base`
  routes/             file routes: __root.tsx, index.tsx (daily), rompecabezas.$id.tsx, archivo.tsx
  components/         UI: board, tiles, solved groups, mistakes, controls, end screen, toasts
  game/               pure game logic (guess state, daily index, share text, localStorage)
  data/schema.ts      Puzzle types (zod) and the validator used by the script and the tests
  data/puzzles.ts     loads every puzzles/*.json with import.meta.glob, sorted by file name
scripts/              validate-puzzles.ts and other one-off tools
.github/workflows/    CI on pull requests, Pages deploy on push to main
```

Game logic in `src/game/` stays free of React and DOM so it is testable with plain Vitest. Components call it; they do not reimplement it.

## Rules

- **UI copy is Spanish.** Neutral Latin American Spanish, correct accents and ñ. Button labels: `Mezclar`, `Deseleccionar todo`, `Enviar`, `Compartir`. Feedback: `¡Casi!` (one away), `Ya lo intentaste` (repeated guess), `Errores restantes`. Difficulty colors are named amarillo, verde, azul, morado, from easiest to hardest.
- **Puzzle format.** One file per puzzle at `puzzles/NNN.json`; the file name is the puzzle number `id`, zero-padded to 3 digits. Shape:

  ```json
  {
    "id": 1,
    "language": "es-MX",
    "difficulty": "hard",
    "words": ["...16 shuffled words, the grid order..."],
    "groups": [
      { "difficulty": "yellow", "category": "Título del grupo", "mechanic": "...", "words": ["a", "b", "c", "d"], "explanation": "..." },
      { "difficulty": "green", "...": "..." },
      { "difficulty": "blue", "...": "..." },
      { "difficulty": "purple", "...": "..." }
    ],
    "misdirections": [{ "apparentCategory": "...", "words": ["..."], "type": "near-miss", "explanation": "..." }],
    "validation": { "uniqueWords": 16, "alternativeCompleteSolutionsFound": 0, "confidence": 0.9, "editorialNotes": "..." }
  }
  ```

  Player-facing fields: `words` (the grid, in that order), `groups[].category` (the bar title), `groups[].difficulty` (yellow, green, blue, purple = amarillo, verde, azul, morado, easiest to hardest) and `groups[].explanation` (shown on the end screen). `mechanic`, `misdirections` and `validation` are editorial metadata and are never shown before the game ends. `pnpm validate:puzzles` enforces: 16 unique words (ignoring case and accents), `words` is a permutation of the four groups' words, exactly four groups with the four difficulties in that order, distinct categories, `id` matches the file name, unique ids across files, non-empty NFC strings without stray whitespace, misdirection words that exist in the puzzle.
- **Puzzle quality.** Each group has one clear category that explains all four words. Difficulty rises from an obvious category to wordplay (hidden words, `___ de ___` fill-ins, things that are also something else). Include at least one misdirection: a word that plausibly fits two groups but completes only one. Prefer words known across Latin America; a deliberate regionalism belongs in the purple group. Proofread spelling and accents before committing.
- **Adding a puzzle.** Create `puzzles/NNN.json` with the next free number as both file name and `id`, then run `pnpm validate:puzzles`. The daily puzzle is chosen by calendar date and cycles through the files in name order, so never renumber or delete published puzzles; only add. Files `901.json` to `903.json` are development placeholders (`editorialNotes: "placeholder de desarrollo"`) that can be deleted once the real set is in; tests use fixtures under `src/`, not this folder.
- **Run `pnpm check` before every commit.** Hooks in `.claude/settings.json` run Biome on each edited file and `pnpm check` before the agent stops, but the command is the source of truth.

## pstack

This repo uses the [pstack](https://github.com/cursor/plugins/tree/main/pstack) plugin as its agent harness. It is installed at project scope: `.claude/settings.json` registers the `cursor-plugins` marketplace and enables `pstack@cursor-plugins`, so Claude Code loads it for anyone who opens this repo. Skills are invoked with the `pstack:` prefix.

- `/pstack:poteto-mode <task>` is the entry point for any non-trivial work. It matches the task to a playbook (feature, bug fix, refactoring, investigation, babysit, shipping, ...) and routes to the other skills as needed.
- `/pstack:interrogate review this pr` for an adversarial review of a diff.
- `/pstack:how`, `/pstack:why`, `/pstack:teach` to understand the code or its history.
- `/pstack:setup-pstack` once per machine to pick models and a reasoning budget. It writes `~/.claude/rules/pstack-models.md`, which is user config, not repo config; defaults apply when it is absent.
- `/pstack:poteto-help` when unsure which skill fits.

The pstack principles apply to this repo's code: prefer deletion and the smallest change, model the game in a typed state machine rather than scattered conditionals, keep guards at boundaries (puzzle data, localStorage, URL params) and trust internal types, and prove a change works against the running app, not just the compiler.

## Commits and pull requests

Follow pstack's opening-a-pr playbook. Commit titles use `type(scope): subject`, small landable commits. PR bodies are a briefing under 40 lines with these `##` headings in order, dropping empty ones: `Why`, `What changed`, `Scope`, `Tradeoffs`, `Blast Radius`, `Verification`.
