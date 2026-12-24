# Puzzle pipeline

Generates Conexiones puzzles with Claude in two independent passes and publishes only what survives review: architect → deterministic validation → blind solver → reconciliation → (editorial judge) → weighted scoring → feedback retries → clues for the accepted puzzle. Design notes and trade-offs: [PLAN.md](./PLAN.md).

## Setup

```sh
pnpm install                               # at the repo root: the generator uses the game's puzzle rules
pnpm -C tools/puzzle-pipeline install
cd tools/puzzle-pipeline
```

Without the first one every command stops with `Cannot find package 'zod' imported from .../src/data/schema.ts`.

No API key is needed when Claude Code is signed in on this machine (`claude auth login`, once): the default provider `auto` runs every model call through the local Claude Code login. To bill an Anthropic API key instead, put `ANTHROPIC_API_KEY` in the shell or in a gitignored `.env` (here or at the repo root, see `.env.example`); `auto` then picks the SDK. Default model for every role is `claude-opus-5-6` (needs 30-day data retention); change per role in `config.json`.

## Providers

| Provider        | How it calls Claude                                                                                                                                                                                                                                                                                                                                                              | Pick it with                                      |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `claude-code`   | One headless `claude -p` subprocess per call, on the user's Claude Code login (plan usage, no key). `--json-schema` enforces the same JSON schema as the SDK path, `--tools ""` leaves the model no tools, and settings files, hooks, MCP servers and skills are disabled. Usage and the cost estimate come from the CLI's result envelope (list prices, informative on a plan). | `auto` without a key, or `--provider claude-code` |
| `anthropic-sdk` | `@anthropic-ai/sdk` `messages.parse` with `zodOutputFormat`, billed to `ANTHROPIC_API_KEY`.                                                                                                                                                                                                                                                                                      | `auto` with a key, or `--provider anthropic-sdk`  |

Both implement the same `StructuredCompletionProvider` interface, so the architect, blind solver, judge and clue writer are identical: separate calls that share no context, and the solver still receives only the 16 uppercase words (and the theme's name on an [event puzzle](#event-puzzles)). Differences of the `claude-code` provider: a retried architect conversation is sent as one transcribed prompt instead of multi-turn messages; `maxTokens` is not enforced (the CLI has no flag for it); a reply that is not valid JSON for the schema is requested once more before the call counts as a failed attempt; the child process gets the parent environment minus every `CLAUDE*` variable except the login configuration (`CLAUDE_CONFIG_DIR`, `CLAUDE_CODE_OAUTH_TOKEN`, the Bedrock/Vertex/Foundry switches) and minus `ANTHROPIC_API_KEY`, so a run from inside a Claude Code session gets no session side effects and always bills the login. The `claude` executable must be on `PATH`; each call is killed after 10 minutes.

## Generate → review → publish

```sh
pnpm generate --count 5                    # hard puzzles (the default tier): puzzles/NNN.json + generation/NNN.meta.json + generation/runs/<run>.json
pnpm generate --count 3 --difficulty easy  # a batch of one tier; ids keep counting across tiers (900-999 are ignored)
pnpm generate --count 1 --tiles pictogram  # a pictogram special: every tile one emoji glyph with a Spanish label, always medium
pnpm generate --theme navidad --date 2026-12-25  # an event puzzle: the daily one on that date
pnpm generate --count 20 --replace-all     # escape hatch: replace every existing puzzle with this batch, numbered from 001
pnpm write-clues                           # clues for committed puzzles that lack them (see Clues)
pnpm publish-puzzles                       # git add puzzles/ generation/, commit "feat(puzzles): add puzzles NNN-NNN", push current branch
```

1. **Generate.** Each puzzle gets up to `--max-attempts` (default 3) architect attempts. A candidate is accepted only if it passes the deterministic validation (structure and [repeats](#no-repeats)), the blind solver does not find a defensible alternative complete solution, no category or expression is judged invalid, and the weighted score reaches `scoring.acceptance.minTotal`. Then its four [clues](#clues) are written. Rejected candidates are never written; the CLI exits non-zero if any puzzle failed and prints token usage and estimated cost for the batch.
2. **Review.** Open the new `puzzles/NNN.json` files and play them (`pnpm dev` at the repo root, `/conexiones/rompecabezas/NNN`). `generation/NNN.meta.json` has every attempt: provider, prompts and model versions, the solver's report, reconciliation, judge verdict, scores, feedback sent back, usage, cost and latency. Delete a puzzle file and its meta file if you reject it by hand; never renumber.
3. **Publish.** `pnpm publish-puzzles` stages only `puzzles/` and `generation/`, commits with the puzzle numbers and pushes the current branch (never force). It refuses on `main`, which takes changes only through a pull request: `git switch -c <name>` takes your new files along. It lists every file as `added`, `changed` or `deleted` first; `--dry-run` stops there. Open a pull request and merge it to deploy; the deploy gives the new puzzles their days (see [The daily rotation](#the-daily-rotation)).

Other flags: `--difficulty easy|medium|hard` (one tier per batch, default `output.difficulty`); `--tiles text|pictogram` (default `output.tiles`; `pictogram` forces the medium tier and rejects any other `--difficulty`); `--theme`, `--date` and `--subject` (see [Event puzzles](#event-puzzles)); `--provider anthropic-sdk|claude-code|auto`; `--replace-all` and `--yes` (see [Adding and replacing](#adding-and-replacing)); `--dry-run` runs everything and writes nothing; `--mock` replays fixture responses with no API calls (implies `--dry-run`; fixtures are checked for repeats against each other, not against `puzzles/`); `--model`, `--architect-model`, `--solver-model`, `--judge-model` (the clue writer's model is in `config.json`, or `write-clues --model`), `--judge-mode always|on-uncertainty|never`; `--config <path>`.

## The game's rules

What makes a puzzle valid is written once, in `src/data/` at the repo root. The game's `pnpm validate:puzzles` runs those rules on the files in `puzzles/`, and the generator runs the same functions on every candidate, before the solver is paid for. It takes them through `src/game.ts`; nothing else here reaches into the app, and a test fails when the generator declares a rule of its own that the game has (`test/game.test.ts`). Why: [record 0012](../../docs/adr/0012-the-generator-imports-the-games-rules.md).

- `contentIssues` says what is wrong with the words, categories, decoys and labels. Its messages are written for both readers: they go back to the architect as they are.
- `validatePuzzleFile` then judges the file the candidate would become. What only it objects to comes back as `[game-rule]`, so no accepted candidate fails `pnpm validate:puzzles`.
- Everything that is wrong goes back in one answer, because each attempt is paid for. A decoy without words is left out instead, unless the tier's decoy minimums need it.
- `clueIssues` checks the [clues](#clues).

**To change a rule,** change it there, then run `pnpm check` at the root and here. What stays here is what a puzzle file cannot get wrong or the game does not care about: the shape of a model's answer (`src/validation/structural.ts`), [repeats](#no-repeats), scoring and the retry feedback.

## Clues

A player who is stuck has three tips: a written clue, two words that go together, and the category. The last two come from the puzzle; the clue is `groups[].clue`, one short sentence per group, because the first tip can land on any of them.

**On new puzzles** `generate` asks for them once the puzzle is accepted, in a call of its own (role `clues`, `prompts/clues.vN.md`) that sees the whole solution. The blind solver and the judge have finished by then, so no clue can reach them. If the clues still break a rule after `--max-attempts` calls, the puzzle is not published and the run says `clues-not-written`.

**On committed puzzles** `pnpm write-clues` fills in the missing ones:

```sh
pnpm write-clues                           # every real puzzle that lacks a clue; the others cost no call
pnpm write-clues --puzzle 12 --puzzle 13   # only these
pnpm write-clues --puzzle 12 --group green --feedback "It also fits the blue group."   # write one again
```

It only adds or replaces `clue` lines, refuses a file that changed while it was working, and can be run again at any time. It takes `--max-attempts`, `--model`, `--provider` and `--dry-run` too. It never prints a clue, because the clues are spoilers. Each run leaves `generation/runs/<run>-clues.json` with the clues, the rejected ones, the prompt version, usage and cost.

**The rules** are in `src/data/clues.ts` at the repo root, the same code that `pnpm validate:puzzles` runs. A clue has at most 90 characters and contains neither an entry of its group (its name, on a pictogram) nor a meaningful word of its category, also in the plural, in the other gender or as another word of the same family. A broken rule goes back to the writer with the word to avoid:

```
- yellow: the clue "Los usas en la cocina." says "cocina", which gives away the category "Cosas de cocina".
```

A program cannot tell whether a clue helps. Read them with the board in front of you: true of all four entries, not better for another group, not the answer. Write a weak one again with `--group` and `--feedback`.

## Event puzzles

An event puzzle is about one theme, looks different in the archive, and is everybody's daily puzzle on its date. To make one for Christmas:

```sh
git switch main && git pull                # the newest puzzles and their days
git switch -c navidad
pnpm generate --theme navidad --date 2026-12-25 --difficulty medium --judge-mode always
pnpm publish-puzzles                       # after reviewing and playing it
```

Merge it before the date starts. `pnpm schedule:puzzles` at the repo root shows the day it takes: `2026-12-25  #29  event, instead of #3`.

| Flags                       | What you get                                                                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `--theme <id>`              | Puzzles about the theme, with its icon and tint. Without a date they are only in the archive, and are never the daily puzzle.      |
| `--theme <id> --date <day>` | One event puzzle. `--count` may be left out; more than 1 is an error, and so is a day that is over or already has an event puzzle. |
| `--subject "..."`           | Ordinary puzzles about a one-off subject. No styling, they join the daily rotation, and players are not told the subject.          |
| `--theme` and `--subject`   | The subject narrows the theme: `--theme navidad --subject "solo las posadas"`.                                                     |

They combine with `--difficulty`, `--tiles pictogram`, `--mock`, `--dry-run` and `--replace-all`. A set made only of themed puzzles has no daily puzzle on ordinary days, so `--replace-all --theme` warns about it.

**On its date** the event puzzle replaces that day's regular puzzle, from midnight to midnight where each player is. The regular puzzle loses that turn and stays in the archive; the days before and after do not move. The date lives in the puzzle file, not in `puzzles/rotation.json`, and themed puzzles never enter the rotation, so nobody gets Christmas in March. If it is deployed when its day has already started, that day's puzzle changes for everyone at that moment.

**The prompt.** `prompts/subject.v1.md` goes after the tier (and tiles) addendum. It asks for four groups that belong to the subject from clearly different angles, and for every word to be tested against every category: when all 16 words come from one world, a word fits a second group by accident more often. That is also why `--judge-mode always` is worth its cost here. The repeat checks apply as usual.

**The solver is told the theme's name**, because players read it before they start: the solver stands in for them, and hiding it would make the puzzle look harder, and its accidental overlaps rarer, than they are. It gets only the name (`Navidad`), never the subject text, nor a `--subject`, which players do not see either. The judge gets both.

### Adding a theme

1. Add an entry to `src/data/themes.json` at the repo root:

   ```json
   "dia-de-muertos": {
   	"name": "Día de Muertos",
   	"subject": "Día de Muertos as it is lived in Mexico: the ofrenda, ...",
   	"icon": "💀",
   	"color": { "light": "#7e22ce", "dark": "#d8b4fe" }
   }
   ```

   The key is what `--theme` takes: lowercase letters without accents, digits and hyphens. `name` is what players read. `subject` is the brief for the architect: name several different corners of the subject, because the four groups come from there. `icon` is one emoji; the app draws its flat Noto Emoji outline in `color`. `"ribbon": true` adds the thin gift ribbon.

2. Run `pnpm build:theme-icons` at the repo root, which cuts the outline into `src/data/theme-icons.json`.
3. Run `pnpm check`: it fails if the icon is missing or the color is too faint to read in light or dark. Then look at the row with `pnpm dev` once a puzzle uses the theme.

## Adding and replacing

**Adding is the default.** A run continues after the highest number that has a puzzle or a meta file (900-999 ignored, gaps left alone) and creates files without ever overwriting one. If a file with that number appears while a puzzle is being generated, the puzzle takes the next free number and the log says so.

**`--replace-all` swaps the whole set** for the new batch, numbered from 001. It combines with `--difficulty`, `--tiles`, `--theme`, `--date`, `--subject`, `--dry-run` and `--mock`.

1. It says how many puzzles will go and asks. `--yes` skips the question; without a terminal and without `--yes` it refuses.
2. It refuses while `puzzles/` or `generation/` has uncommitted changes, because git is what brings the old set back.
3. It generates into `.staging/<run>/` (gitignored, `paths.staging`). The set being replaced still counts as earlier puzzles, so the new one does not repeat it.
4. Only when all `--count` puzzles are accepted does it remove the old puzzles and their meta files, move the new ones in and empty the daily schedule. Placeholders 900-999 and old run logs stay. To undo before publishing, from the repo root: `git restore puzzles generation && git clean -f puzzles generation`.

The batch runs to the end even when a puzzle fails. If any was not accepted, if an error or Ctrl-C cut the run short, or if the published files changed meanwhile, the old set stays as it was, the accepted puzzles stay in `.staging/<run>/`, and the command prints that path and exits non-zero. To go ahead with those anyway, from the repo root:

```sh
rm puzzles/[0-8]*.json generation/[0-8]*.meta.json
cp -R tools/puzzle-pipeline/.staging/<run>/{puzzles,generation} .
```

Players keep their progress only on puzzles whose 16 words did not change; a replaced puzzle starts fresh under its old number.

**Today's puzzle changes**, because the old one is gone. The daily puzzle starts over: #1 on the day the new set is deployed, #2 the next day, and so on.

## The daily rotation

`puzzles/rotation.json` decides each day's puzzle. An entry says: from this date, start at this puzzle, and these are the puzzles that joined. The app uses the last entry that has started and goes through every puzzle scheduled so far, over and over. Themed puzzles are never in it: an [event puzzle](#event-puzzles) covers its own date and the count goes on underneath, as if that day's regular puzzle had been played.

**You never write it.** The deploy workflow does (`pnpm schedule:puzzles --write` at the repo root), because only the deploy knows the day the puzzles go live; a date chosen by `publish-puzzles` could be over by the time a pull request is merged. After the site is deployed, the workflow adds the new entry to `main` through a pull request that merges itself ([why](../../docs/adr/0011-main-takes-only-pull-requests.md)), so **run `git pull` on `main` before you generate or publish again.**

- **Today and every past day stay as they were**, in every time zone, however late the deploy is.
- **New puzzles start on the first date that has not begun anywhere in the world.** In Mexico that is two days after the deploy, or the next day when it runs before 3 a.m. They come in order, and then the whole set goes on from #1.
- **Nothing cuts in.** If some puzzles have not had their first day yet, the new ones wait for them. Two batches close together play one after the other.

| 20 puzzles (#9 to #28) deployed on | Until they start             | #9 to #28                 | After            |
| ---------------------------------- | ---------------------------- | ------------------------- | ---------------- |
| December 26, during the first turn | #4 to #8, December 26 to 30  | December 31 to January 19 | #1 on January 20 |
| January 10, after the first turn   | #3 and #4, January 10 and 11 | January 12 to 31          | #1 on February 1 |

`pnpm schedule:puzzles` at the repo root prints the calendar, including the days a deploy right now would give to puzzles that have none. `pnpm validate:puzzles` lists those puzzles and fails when the file is missing, names a puzzle that does not exist or has a theme, or does not add up.

If only the workflow's `record` job fails, the site is fine but `main` does not know the new days. Choose **Re-run failed jobs** on that run before you deploy anything else: it records the days the site already has. Never **Re-run all jobs** there: it builds again and can give the puzzles other days, also ones already played. If `record` left a pull request open, merging that one by hand works too. If another deploy has run since, do neither: close the old pull request, whose days are out of date.

## No repeats

The architect receives every category and every word that earlier puzzles use, including the ones accepted earlier in the same batch. The deterministic validation then rejects a candidate that:

- **repeats a category**, compared without case, accents, punctuation or spacing; or
- **reuses more than `validation.maxReusedWords` words** (2) of all earlier puzzles together, compared without case or accents.

The rejection names what to change and goes back to the architect, before any solver call:

```
[category-reused] Category "CERVEZAS, mexicanas" (yellow) was already used in puzzle #1 as "Cervezas mexicanas". Build this group on a different idea.
[words-reused] 3 entries were already used in earlier puzzles, and at most 2 may be: "Corona" (#1), "Indio" (#1), "sierra" (#5, #7). Replace at least 1 of them.
```

Pictogram puzzles take part like this: categories count across both kinds, because the idea is the same whether words or pictures fill it. Entries count only within a kind, because finding 🦁 is not finding LEÓN. A pictogram repeats by glyph or by name, so 🐁 repeats 🐭 when both are «ratón».

Only new candidates are checked; the committed puzzles stay valid. The blind solver sees none of this.

## Difficulty tiers

`--difficulty` picks the tier for the whole batch and the pipeline stamps it into `puzzles/NNN.json` (`difficulty`) and `generation/NNN.meta.json` (`config.difficulty`: tier, addendum version and SHA-256), whatever the architect echoed. The tier changes three things; the blind solver is never told it.

| Tier     | Architect brief (`prompts/architect.v1.md` + `prompts/difficulty.<tier>.v1.md`)                                                                                                                                                                                                         | Scoring (`tiers.<tier>.scoring` over `scoring`)                                                                                                | Solver expected to find |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `easy`   | Four semantic or cultural groups in everyday pan-Latin-American vocabulary; purple at most a mild fill-in (`Reloj de ___`) or a common secondary meaning; no letter play of any kind; exactly one near-miss trio and two or three ambiguous words, no false group, no reinterpretation. | Decoy minimums 1 near-miss, 2 ambiguous, 1 cross-group; misdirection weight 10, accessibility weight 20; accessibility ≥ 70, progression ≥ 60. | all four groups         |
| `medium` | Yellow and green semantic or cultural; blue and purple from idioms, fill-ins and secondary meanings; at most one structural-wordplay group, in purple; the brief's full misdirection minimum; a regionalism only in purple.                                                             | Base scoring.                                                                                                                                  | yellow, green, blue     |
| `hard`   | The brief unchanged: full mechanics (letter transformations, hidden words, anagrams, accents), full misdirection.                                                                                                                                                                       | Base scoring.                                                                                                                                  | yellow                  |

A group the tier expects the solver to find that the solver misses (`EXPECTED_SOLVED` in `src/evaluation/reconcile.ts`) becomes a warning in the log, the judge request and the architect's retry feedback, and costs 15 points of `difficultyProgression`; it is never a hard reject, so an unsolved purple on a hard puzzle stays acceptable. The judge (`prompts/judge.v2.md`) receives the tier and its addendum and scores misdirection and progression against that bar rather than the hardest one. To change what a tier asks for, add `prompts/difficulty.<tier>.v2.md` and point `tiers.<tier>.promptVersion` at it; to change how it is scored, edit `tiers.<tier>.scoring` (any subset of `weights`, `misdirection`, `acceptance`, `hardReject`).

## Pictogram puzzles

`--tiles pictogram` commissions a picture special: all 16 entries are emoji glyphs that the app draws in its monochrome Noto Emoji subset, and the file carries `tiles: "pictogram"` plus `labels`, the Spanish name of every glyph (shown only on the end screen). The tier is always `medium` (`PICTOGRAM_TIER`); the run fails at startup with any other `--difficulty`. What changes:

| Stage      | Pictogram run                                                                                                                                                                                                                                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architect  | System prompt = brief + `difficulty.medium.vN.md` + `prompts/tiles.pictogram.vN.md` (`tiles.pictogram.promptVersion`); the task asks for bare single-code-point glyphs and a `labels` list (`{ "glyph": "🦒", "label": "jirafa" }`); the response schema requires `labels`.                                                                 |
| Validation | Besides the structural rules: every entry is one grapheme cluster and one code point once presentation selectors are stripped (no joiner sequences, flags, keycaps or skin tones), pictographic, and in the app's font coverage (the committed `src/data/pictogram-coverage.json`); every glyph has one non-empty label, labels are unique. |
| Solver     | Receives the 16 glyphs and one sentence saying they are pictograms known by their Spanish names: no labels, categories or tier.                                                                                                                                                                                                             |
| Judge      | Receives the tiles addendum and the labels with the intended solution.                                                                                                                                                                                                                                                                      |
| Output     | `puzzles/NNN.json` with `tiles` after `difficulty` and `labels` after `groups` (text puzzles keep their shape); `config.tiles` in the meta file records the kind, addendum version and SHA-256. Then run `pnpm build:pictogram-font` at the repo root, or just `pnpm build`, so the font subset includes the new glyphs.                    |

A text run rejects any entry that contains a pictogram (`pictogram-in-text`): puzzles never mix words and pictures.

## Configuration (`config.json`)

| Key                                           | Meaning                                                                                                                                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `batchSize`, `maxAttempts`                    | Defaults for `--count` and `--max-attempts`                                                                                                                                                 |
| `provider`                                    | `auto` (default: SDK when `ANTHROPIC_API_KEY` is set, otherwise Claude Code), `anthropic-sdk` or `claude-code`; `--provider` overrides                                                      |
| `roles.<architect\|solver\|judge\|clues>`     | `model`, `effort`, `maxTokens`, `promptVersion` (file `prompts/<role>.<version>.md`); judge also has `mode`                                                                                 |
| `output.difficulty`, `tiers.<tier>`           | Default tier for `--difficulty`; per tier, `promptVersion` of the addendum and an optional partial `scoring` merged over the base                                                           |
| `output.tiles`, `tiles.pictogram`             | Default kind for `--tiles` (`text`); `promptVersion` of the pictogram addendum `prompts/tiles.pictogram.<version>.md`                                                                       |
| `subject.promptVersion`                       | Version of `prompts/subject.<version>.md`, used on a run with `--theme` or `--subject`                                                                                                      |
| `scoring.weights`                             | Percent weights per dimension (linguistic validity, solution uniqueness, misdirection quality, category originality, difficulty progression, vocabulary accessibility)                      |
| `scoring.misdirection`                        | Decoys of each kind (`nearMiss`, `falseGroup`, `ambiguous`, `reinterpretation`, `crossGroup`) that earn full misdirection marks; zero drops a kind; also the minimums told to the architect |
| `scoring.acceptance`                          | `minTotal` and optional `minPerDimension` floors                                                                                                                                            |
| `scoring.hardReject`                          | Which criteria reject regardless of score; `trustSolverFlagsWithoutJudge` decides what happens when the judge is off                                                                        |
| `validation.maxReusedWords`                   | How many words of earlier puzzles a new one may reuse (2); a repeated category is always rejected                                                                                           |
| `pricing`                                     | USD per million tokens per model, used for the cost estimate when the provider reports none                                                                                                 |
| `output.language`, `shuffleSeedSalt`, `paths` | Fixed `language` value, seed for the reproducible board shuffle, output and staging folders                                                                                                 |

## Development

```sh
pnpm test        # vitest, mocked provider and a scripted `claude` subprocess
pnpm typecheck   # tsc --noEmit
pnpm lint:fix    # biome check --write
```

Layout: `src/game.ts` (the only door to [the game's rules](#the-games-rules)), `src/commission.ts` (`--theme`, `--date`, `--subject`), `src/schema` (zod schemas and types), `src/validation` (text cleanup, structural checks, repeats), `src/generation` (architect and clue requests, feedback), `src/evaluation` (solver request, reconciliation, judge, scoring), `src/provider` (provider interface, Anthropic SDK and Claude Code implementations, provider selection, mock, pricing), `src/persistence`, `src/pipeline`, `src/cli`.
