# Conexiones

A Spanish-language take on the NYT word game Connections, at https://ernestor.github.io/conexiones/ (base path `/conexiones/`): everybody gets the same new puzzles each day and can compare results. A static site: TanStack Start (React 19, TypeScript, Vite) prerenders every route, the client takes over, and there is no server at runtime. Tailwind CSS v4, Vitest, Biome, pnpm. Code and docs are in English; players read Spanish.

This file is a map. The rules for one part of the code are in `.claude/rules/`, listed under "Where things are".

## Always

- **Never spoil a puzzle: the owner plays them.** No word, picture, category, clue or label of a real puzzle in a message, commit, pull request, screenshot, log or test board. Name a puzzle by its number. `rg` skips the puzzles and the generator's logs (`.rgignore`), `git grep` and `grep -r` do not; to search them on purpose, name the folder (`rg <text> puzzles/`), because a filter such as `-g 'puzzles/*.json'` finds nothing and does not say why. Screenshots and tests show invented ones (`src/game/fixtures.ts`, `src/data/demos.ts`).
- **Nobody hears a test, and no test reaches the real counter** at goatcounter.com. Every browser comes from `openBrowser` (`scripts/silent-browser.ts`), throwaway scripts included. Never play the win sound aloud. Try things on a local build, not on the published site.
- **The repo, its pull requests and its Actions logs are public.** Nothing private in them: no email address, nothing about the owner's family or anybody's age, no folder of this Mac (write paths from the repo root), no API key.
- **Saves, stats and streaks outlive every change.** They exist only on each player's device. What an older version saved has to load, and only `openProgress` saves progress. Read `game-logic.md` first.
- **Published puzzles keep their number and their day.** Saves and shared results name a puzzle by its number: never renumber or delete one, and never change the date of one that has opened. A day has at most one puzzle of each type. Never run `generate --replace-all` on your own initiative.
- **A puzzle is locked until midnight, where the player is, at the start of its date.** Before that no page, link, filter or built HTML shows what is in it, so a route's loader never returns a puzzle.
- **The kids section (`/ninos`) stays apart** and is never counted: no link to an ordinary puzzle but the title, nothing of it in the ordinary days, archive, stats or streak, and no visit, event or request to the counter.
- **`main` changes only through a pull request,** and you never merge one unless told to.
- Make the smallest change that does it, and prefer deleting. Check data at the edges (puzzle files, localStorage, URLs) and trust the types inside.
- Run `pnpm check` before every commit, and `pnpm -C tools/puzzle-pipeline check` after a change there or in `src/data/`. The check at the end of a chat sees only what is not committed yet. A change that players notice is proven on the real build: the `verify-conexiones` skill says how.

## Commands

- `pnpm dev`: http://localhost:3000/conexiones/. `pnpm build`, then `pnpm preview`: the real site.
- `pnpm check`: types, Biome, unit tests and puzzle files. `pnpm lint:fix` formats.
- `pnpm smoke <part>`: plays the build in a browser; `--list` prints the parts. Needs `pnpm build` first.
- `pnpm validate:puzzles`; `pnpm schedule:puzzles`: each day's puzzles and what is missing.
- `pnpm build:theme-icons`, `build:icons`, `build:pictogram-coverage`: rewrite committed files after a change of their source; a unit test fails until you do.
- `pnpm -C tools/puzzle-pipeline generate | write-clues | reject-idea | publish-puzzles | check`: the generator, a package with an install of its own.

## Where things are

The names in brackets are files in `.claude/rules/`. Claude Code loads one by itself when it opens a file that its `paths` name, but not for a search over many files, a pipe or a script's edit. Then, or with another agent, open it yourself before you change anything there.

- `puzzles/NNN.json`, `src/data/`: the puzzles, their format, rules and dates [`puzzle-files.md`]; themes, pictograms, icons, colors and their contrast [`themes-and-pictograms.md`]
- `tools/puzzle-pipeline/`, `generation/`: making puzzles with AI [`generator.md`]
- `src/game/`: the logic, without React: guesses, tips, days, locks, streaks, saves, shared text [`game-logic.md`]
- `src/routes/`, `src/components/`: the pages and all that is on them [`interface.md`, for every change that players see], and by part:
  - board, tips, end of a game, win sound [`playing.md`]
  - results calendar and archive [`calendar-and-archive.md`]
  - menu, light and dark, erasing the progress, page about privacy [`menu.md`]
  - tutorial, written rules, install help [`tutorial.md`]
  - kids section [`kids.md`]
- `src/offline/`, `src/data/months.ts`, the build scripts: what a page downloads, offline play, updates [`loading-and-offline.md`]
- `src/metrics/`: what the site counts [`metrics.md`]
- `scripts/smoke.ts`, `scripts/smoke/`, `scripts/silent-browser.ts`: browser tests [`browser-tests.md`]
- `.github/workflows/`, `docs/deploy.md`: CI and the deploy [`workflows.md`]
- `.claude/skills/verify-conexiones/`: how to drive the site, and a page for each feature with what it does and how to test it. Read the feature's page before you change it, and update it in the same pull request.
- `docs/adr/`: why things are as they are; the file names say what was decided. Read the matching record before you change how something works, and add one when a choice is surprising or hard to undo.

## Words

One name for each thing, in code and in docs:

- **Group:** four entries with one **category**, its title. A group's **difficulty** is its color, `yellow` to `purple`.
- **Tier:** the puzzle's own `difficulty`, `easy`, `medium` or `hard`. **Type:** the tier or, for pictures, `pictogram`.
- **Pictogram puzzle:** every entry is a **glyph**, one emoji, with a **label**, its Spanish name.
- **Theme:** a holiday of `themes.json`. Light and dark are the **appearance**, never a theme.
- **Tip** (`Pista`): one of the three helps: clue, pair, category. **Clue:** only the written sentence.
- **Guess:** four words that a player sends. **Attempt:** one round of the generator. **Mistake:** a wrong guess.
- **Misdirection, decoy:** entries that seem to belong together and do not.
- **Card:** what the site knows of a puzzle without its content. **Month file:** the content.
- **Release:** the files of one deploy that a device keeps.
- **Stats:** the player's own. **Counts:** what the site sends to GoatCounter.

## Pull requests

One for each change, small, from a branch to `main`. Commit titles are `type(scope): subject`, and the reason goes in the body. The description is under 40 lines with these headings, without the empty ones: `Why`, `What changed`, `Scope`, `Tradeoffs`, `Blast Radius`, `Verification`. A change that players see shows screenshots with invented puzzles: [how](./.claude/skills/verify-conexiones/pull-request-screenshots.md). CI does not run while the branch conflicts with `main`.

## Adding a rule

First ask if a type, a test or the linter can hold it; then no text is needed. If not, write one line, without its history, in the file of `.claude/rules/` for that code. It goes here only if it matters in every task: `pnpm check` fails when this file grows past its limit.
