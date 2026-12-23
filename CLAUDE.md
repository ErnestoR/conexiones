# Conexiones

A Spanish-language version of the NYT word game Connections, built so two players can play the same daily puzzle and compare results. Static site, deployed to GitHub Pages at https://ernestor.github.io/conexiones/ under the base path `/conexiones/`.

## Stack

- TanStack Start (React 19, TypeScript) with TanStack Router, built with Vite. Every route is prerendered to static HTML and the client takes over; there is no server at runtime.
- Tailwind CSS v4. Dark mode follows `prefers-color-scheme`. Mobile first.
- Vitest for tests, Biome for lint and format, pnpm for packages.

## Commands

| Command                                         | What it does                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                      | Dev server at http://localhost:3000                                                                                                                                                                                                                                                                           |
| `pnpm typecheck`                                | `tsc --noEmit`                                                                                                                                                                                                                                                                                                |
| `pnpm lint` / `pnpm lint:fix`                   | Biome check (format + lint), optionally with fixes                                                                                                                                                                                                                                                            |
| `pnpm test`                                     | Vitest, single run                                                                                                                                                                                                                                                                                            |
| `pnpm validate:puzzles`                         | Puzzle data checks for `puzzles/*.json`                                                                                                                                                                                                                                                                       |
| `pnpm check`                                    | typecheck + lint + test + puzzle validation. Run it before every commit.                                                                                                                                                                                                                                      |
| `pnpm build`                                    | Static build to `dist/client`                                                                                                                                                                                                                                                                                 |
| `pnpm preview`                                  | Serve the production build locally at the `/conexiones/` base path                                                                                                                                                                                                                                            |
| `pnpm smoke`                                    | Playwright smoke test against the production build (needs `pnpm build` and `pnpm exec playwright install chromium-headless-shell` once)                                                                                                                                                                       |
| `pnpm -C tools/puzzle-pipeline generate`        | AI puzzle generation (architect, deterministic validation, blind solver, editorial scoring) into `puzzles/` and `generation/`. Flags: `--count`, `--max-attempts`, `--difficulty easy\|medium\|hard`, `--provider`, `--dry-run`, `--mock`. Runs on the Claude Code login, or on `ANTHROPIC_API_KEY` when set. |
| `pnpm -C tools/puzzle-pipeline publish-puzzles` | Commits new `puzzles/` and `generation/` files with the puzzle numbers in the title and pushes the current branch                                                                                                                                                                                             |

## Layout

```
puzzles/NNN.json      one puzzle per file, zero-padded 3-digit name (001.json, 002.json, ...)
generation/           NNN.meta.json: editorial metadata of generated puzzle NNN (attempts, prompts, solver findings, scores, cost); runs/: one log per generate run
tools/puzzle-pipeline/ AI generation pipeline, its own pnpm package: prompts/<role>.vN.md and prompts/difficulty.<tier>.vN.md, config.json, src/, test/, PLAN.md, README.md
src/
  router.tsx          getRouter(); the basepath comes from Vite's `base`
  routes/             file routes: __root.tsx, index.tsx (daily), rompecabezas.$id.tsx, archivo.tsx
  components/         UI: board, tiles, solved groups, mistakes, controls, end screen, toasts
  game/               pure game logic (guess state, daily index, share text, localStorage)
  data/schema.ts      Puzzle types (zod), the validator, and playablePuzzles()
  data/puzzles.ts     loads every puzzles/*.json with import.meta.glob, sorted by file name
scripts/              validate-puzzles.ts, smoke.ts and other one-off tools
.claude/              settings and hooks, plus skills/verify-conexiones (how agents drive the real build)
.github/workflows/    CI on pull requests, Pages deploy on push to main
```

## Rules

Each rule names what enforces it, as pstack's `correct` skill asks. "Judgment" means nothing fails when the rule is skipped. When an agent breaks a judgment rule twice, add a check (type, lint, test, script) instead of more prose, and update this table.

| Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Enforced by                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| UI copy is Spanish: neutral Latin American Spanish, correct accents and ñ. Fixed strings: `Mezclar`, `Deseleccionar todo`, `Enviar`, `Compartir`, `¡Casi!`, `Ya lo intentaste`, `Errores restantes`, `Dificultad: fácil\|media\|difícil`, archive chips `Todos`, `Fácil`, `Media`, `Difícil`.                                                                                                                                                                                                                                                                                                         | Judgment. `pnpm smoke` asserts the fixed strings.                                                               |
| Puzzle files follow the format below: 16 unique words (ignoring case and accents), `words` is a permutation of the four groups' words, four groups with the four difficulties in order, distinct categories, `difficulty` is the tier `easy`, `medium` or `hard`, `id` matches the file name, unique ids across files, non-empty NFC strings without stray whitespace, misdirection words that exist in the puzzle.                                                                                                                                                                                   | `pnpm validate:puzzles`, in `pnpm check` and CI.                                                                |
| Ids 900 to 999 are development placeholders (`editorialNotes: "placeholder de desarrollo"`). They are played only while no real puzzle exists.                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `playablePuzzles()` in `src/data/schema.ts`, unit-tested.                                                       |
| Never renumber or delete a published puzzle; only add. The daily puzzle cycles through the files in name order, so a change shifts everyone's day.                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Judgment.                                                                                                       |
| Puzzle quality: one clear category per group, difficulty rising from an obvious category to wordplay (hidden words, `___ de ___` fill-ins, things that are also something else), at least one misdirection that fits two groups but completes one, words known across Latin America with regionalisms only in purple, accents proofread.                                                                                                                                                                                                                                                              | Judgment. Each file's `validation` block records the editor's own checks.                                       |
| Game logic in `src/game/` imports no React or DOM; components call it and never reimplement it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Judgment. Vitest runs `src/game` in a Node environment, so DOM use fails there.                                 |
| Motion lives in components and uses transforms and opacity only (Web Animations API or CSS); every animation is skipped under `prefers-reduced-motion`, and `src/game/` knows nothing about timing.                                                                                                                                                                                                                                                                                                                                                                                                   | Judgment. `pnpm smoke` runs a `reducedMotion: "reduce"` context that must create no move or keyframe animation. |
| `mechanic`, `misdirections` and `validation` are editorial metadata, never rendered before the game ends.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Judgment.                                                                                                       |
| Run `pnpm check` before every commit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Stop hook in `.claude/settings.json`, CI on pull requests, the deploy workflow.                                 |
| Commit titles `type(scope): subject`; PR bodies use the headings in "Commits and pull requests".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Judgment.                                                                                                       |
| Generated puzzles are published only when the pipeline accepts them: structural validation, blind solver reconciliation, editorial score at or above `scoring.acceptance.minTotal` and no hard reject (confirmed alternative complete solution, invalid category or expression, inconsistent transformation). A rejected candidate is never written to `puzzles/`.                                                                                                                                                                                                                                    | `pnpm -C tools/puzzle-pipeline test` (mocked provider); `pnpm generate` exits non-zero when a puzzle fails.     |
| Editorial metadata of generated puzzles (attempts, prompt and model versions, solver findings, scores, usage, cost) lives in `generation/`, never in the puzzle file, which keeps only the documented keys.                                                                                                                                                                                                                                                                                                                                                                                           | `writePuzzleFile` in `tools/puzzle-pipeline/src/persistence/puzzles.ts`, unit-tested.                           |
| The blind solver receives only the 16 words, uppercase as players see them: no categories, difficulties, misdirections or architect conversation.                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `test/pipeline.test.ts` in the pipeline package.                                                                |
| Prompts are versioned files `tools/puzzle-pipeline/prompts/<role>.vN.md` and `prompts/difficulty.<tier>.vN.md`; a prompt change is a new version selected in `config.json` (`roles.<role>.promptVersion`, `tiers.<tier>.promptVersion`), and each meta file records the versions and SHA-256s it ran with.                                                                                                                                                                                                                                                                                            | Judgment.                                                                                                       |
| The tier is the pipeline's, not the architect's: `--difficulty` (default `output.difficulty` in `config.json`, `hard`) stamps `puzzle.difficulty` and the meta file, appends `prompts/difficulty.<tier>.vN.md` to the architect's system prompt, quotes it to the judge, and merges `tiers.<tier>.scoring` over `scoring` (weights, decoy minimums, acceptance). The solver never learns the tier. A group the tier expects the solver to find (`EXPECTED_SOLVED`: all four on easy, yellow to blue on medium, yellow on hard) that it misses is a warning and a progression penalty, never a reject. | `tools/puzzle-pipeline/test/{config,prompts,pipeline,reconcile,scoring}.test.ts`.                               |
| `ANTHROPIC_API_KEY` comes from the shell or a gitignored `.env`; it is never committed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `.gitignore`.                                                                                                   |

### Puzzle format

One file per puzzle at `puzzles/NNN.json`; the file name is the puzzle number `id`, zero-padded to 3 digits.

```json
{
	"id": 1,
	"language": "es-MX",
	"difficulty": "hard",
	"words": ["...16 shuffled words, the grid order..."],
	"groups": [
		{
			"difficulty": "yellow",
			"category": "Título del grupo",
			"mechanic": "...",
			"words": ["a", "b", "c", "d"],
			"explanation": "..."
		},
		{ "difficulty": "green", "...": "..." },
		{ "difficulty": "blue", "...": "..." },
		{ "difficulty": "purple", "...": "..." }
	],
	"misdirections": [
		{
			"apparentCategory": "...",
			"words": ["..."],
			"type": "near-miss",
			"explanation": "..."
		}
	],
	"validation": {
		"uniqueWords": 16,
		"alternativeCompleteSolutionsFound": 0,
		"confidence": 0.9,
		"editorialNotes": "..."
	}
}
```

Player-facing fields: `difficulty` (the tier, `easy` | `medium` | `hard`, shown as the meter and in the share text), `words` (the grid, in that order), `groups[].category` (the solved bar's title), `groups[].difficulty` and `groups[].explanation` (shown on the end screen).

To add a puzzle: run `pnpm -C tools/puzzle-pipeline generate --difficulty <tier>` (see `tools/puzzle-pipeline/README.md`) or create `puzzles/NNN.json` by hand with the next free number as both file name and `id`; then run `pnpm validate:puzzles`, and play it once with `pnpm dev` at `/conexiones/rompecabezas/NNN`. Tests use fixtures under `src/`, not this folder.

## Glossary

Code and files are English; players read Spanish. Call each thing by one name everywhere (pstack's technical-writing rule), using this table. Do not introduce synonyms such as "title", "theme", "level" or "attempt".

| Concept              | In code                                                                                       | In the UI and puzzle files                                | Notes                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Puzzle               | `Puzzle`, `puzzle.id`                                                                         | rompecabezas, `Rompecabezas #12`                          | One `puzzles/NNN.json`; the number is `id`.                                                             |
| Daily puzzle         | `dailyPuzzleIndex`, `dayNumber`, `FIRST_DAY`                                                  | rompecabezas de hoy, `Hoy`                                | Chosen from the local date; cycles through the list.                                                    |
| Group                | `Group`, `puzzle.groups`                                                                      | grupo                                                     | Four per puzzle.                                                                                        |
| Category             | `group.category`                                                                              | the text on a solved bar                                  | The group's title.                                                                                      |
| Difficulty           | `Difficulty`: `yellow`, `green`, `blue`, `purple`                                             | amarillo, verde, azul, morado                             | A group's color, easiest to hardest; emoji 🟨🟩🟦🟪. Not the puzzle's tier.                             |
| Difficulty tier      | `DifficultyTier`: `easy`, `medium`, `hard`; `puzzle.difficulty`, `TIER_NAMES`, `--difficulty` | dificultad: fácil, media, difícil; `Dificultad: fácil`    | Per puzzle, stamped by the generator. Second line of the share text.                                    |
| Difficulty indicator | `DifficultyIndicator`, `TIER_BARS`, `TIER_CLASSES`                                            | the meter next to the puzzle number                       | Three bars: 1 green (easy), 2 yellow (medium), 3 red (hard); `aria-label` `Dificultad: …`.              |
| Archive filter       | search param `dificultad`, `TIER_SLUGS`, `filterByTier`                                       | `Todos`, `Fácil`, `Media`, `Difícil`; `?dificultad=facil` | `Aleatorio` picks within the filter; an empty tier shows `Todavía no hay rompecabezas de dificultad …`. |
| Tier addendum        | `prompts/difficulty.<tier>.vN.md`, `PromptSet.difficulty`, `tiers.<tier>`                     | —                                                         | Appended to the architect's brief and quoted to the judge; `EXPECTED_SOLVED` is the solver bar.         |
| Grid, board          | `puzzle.words` (author's order), `state.order`, `board(state)`                                | tablero; `Mezclar` reshuffles                             | `board` is the unsolved words in display order.                                                         |
| Tile                 | `Tile`                                                                                        | ficha (not shown to players)                              | One word button, uppercase by CSS.                                                                      |
| Selection            | `state.selected`                                                                              | `Deseleccionar todo`                                      | Up to four words.                                                                                       |
| Guess                | `state.guesses`, `submitGuess`                                                                | intento; `Enviar`                                         | Four words in selection order. The only persisted game state.                                           |
| Solved group         | `solvedGroups`                                                                                | grupo resuelto (colored bar)                              |                                                                                                         |
| Mistake              | `mistakesMade`, `mistakesLeft`, `MAX_MISTAKES`                                                | error; `Errores restantes`                                | Four allowed, shown as dots.                                                                            |
| One away             | outcome `one-away`                                                                            | `¡Casi!`                                                  | Three of the four words share a group.                                                                  |
| Repeat               | outcome `repeat`                                                                              | `Ya lo intentaste`                                        | A guess already tried; costs no mistake.                                                                |
| Won, lost            | `GameStatus`: `won`, `lost`                                                                   | `Resuelto`, `Fallido` (archive); `En curso`, `Sin jugar`  |                                                                                                         |
| Share text           | `shareText`, `emojiGrid`                                                                      | `Compartir`, `Resultado copiado`                          | `Conexiones #id`, one emoji row per guess, the URL.                                                     |
| Result grid          | `ResultGrid` in `EndScreen`                                                                   | `Intentos`, `Intento 3: verde, verde, verde, azul`        | Flat squares in the bar colors on the end screen; the emoji squares exist only in the share text.       |
| Explanation          | `group.explanation`                                                                           | explicación (end screen)                                  | Shown only after the game ends.                                                                         |
| Misdirection         | `puzzle.misdirections`, `group.mechanic`                                                      | distractor                                                | Editorial metadata.                                                                                     |
| Placeholder puzzle   | `isPlaceholderId`, `playablePuzzles`                                                          | —                                                         | Ids 900 to 999, development only.                                                                       |
| Archive              | route `/archivo`                                                                              | `Archivo`, `Aleatorio`                                    | Lists every playable puzzle with its status.                                                            |
| Stats                | `Stats`: `played`, `won`, `currentStreak`, `maxStreak`                                        | `Jugados`, `Ganados`, `Racha`, `Mejor racha`              | Streaks follow daily puzzles only.                                                                      |
| Candidate            | `ArchitectOutput`, `candidate`                                                                | —                                                         | A puzzle proposed by the architect, before validation and scoring.                                      |
| Generation attempt   | `AttemptRecord`, `maxAttempts`, `--max-attempts`                                              | ronda de generación (in `editorialNotes`)                 | One architect → validation → solver → score cycle; not a player's guess.                                |
| Blind solver, judge  | roles `solver` and `judge`; `reconcile`, `scoreCandidate`                                     | —                                                         | Second and optional third LLM pass; the solver never sees the solution.                                 |

## pstack

This repo uses the [pstack](https://github.com/cursor/plugins/tree/main/pstack) plugin as its agent harness. It is installed at project scope: `.claude/settings.json` registers the `cursor-plugins` marketplace and enables `pstack@cursor-plugins`, so Claude Code loads it for anyone who opens this repo. Skills are invoked with the `pstack:` prefix.

- `/pstack:poteto-mode <task>` is the entry point for any non-trivial work. It matches the task to a playbook (feature, bug fix, refactoring, investigation, babysit, shipping, ...) and routes to the other skills as needed.
- `/pstack:interrogate review this pr` for an adversarial review of a diff.
- `/pstack:how`, `/pstack:why`, `/pstack:teach` to understand the code or its history. `/pstack:why` reads commits and PR discussions, so rationale belongs in commit bodies and the PR `## Why`.
- `/pstack:setup-pstack` once per machine to pick models and a reasoning budget. It writes `~/.claude/rules/pstack-models.md`, which is user config, not repo config; defaults apply when it is absent.
- `/pstack:poteto-help` when unsure which skill fits.
- `verify-conexiones` (`.claude/skills/verify-conexiones/`) is the project-local verification skill in pstack's format: how to launch, drive and prove the game against the real build, with a feature map. `pnpm smoke` runs its journeys. After a change to routes, components or puzzle loading, run `/pstack:maintain-verification-skill` so the feature map stays true.
- `/pstack:correct` when agents repeat a mistake: it encodes the fix as architecture, a type, a lint or a test and updates the rule table above. `/pstack:no-prose` prunes this file; keep it to what checks cannot catch.
- `/pstack:show-me-your-work` keeps a `decisions.tsv` for long runs. It is gitignored; commit it only when a reviewer needs the trail.

The pstack principles apply to this repo's code: prefer deletion and the smallest change, model the game in a typed state machine rather than scattered conditionals, keep guards at boundaries (puzzle data, localStorage, URL params) and trust internal types, and prove a change works against the running app, not just the compiler.

## Commits and pull requests

Follow pstack's opening-a-pr playbook. Commit titles use `type(scope): subject`, small landable commits. PR bodies are a briefing under 40 lines with these `##` headings in order, dropping empty ones: `Why`, `What changed`, `Scope`, `Tradeoffs`, `Blast Radius`, `Verification`.
