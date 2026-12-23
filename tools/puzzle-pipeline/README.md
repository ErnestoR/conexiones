# Puzzle pipeline

Generates Conexiones puzzles with Claude in two independent passes and publishes only what survives review: architect → deterministic validation → blind solver → reconciliation → (editorial judge) → weighted scoring → feedback retries. Design notes and trade-offs: [PLAN.md](./PLAN.md).

## Setup

```sh
cd tools/puzzle-pipeline
pnpm install
cp .env.example .env   # then put your key in it; .env is gitignored
```

Credentials: `ANTHROPIC_API_KEY` in the shell or in `.env` (here or at the repo root). Default model for every role is `claude-opus-5-6` (needs 30-day data retention); change per role in `config.json`.

## Generate → review → publish

```sh
pnpm generate --count 5            # writes puzzles/NNN.json + generation/NNN.meta.json + generation/runs/<run>.json
pnpm generate --count 20           # later batches continue from the highest published id (900-999 are ignored)
pnpm publish-puzzles               # git add puzzles/ generation/, commit "feat(puzzles): add puzzles NNN-NNN", push current branch
```

1. **Generate.** Each puzzle gets up to `--max-attempts` (default 3) architect attempts. A candidate is accepted only if it passes structural validation, the blind solver does not find a defensible alternative complete solution, no category or expression is judged invalid, and the weighted score reaches `scoring.acceptance.minTotal`. Rejected candidates are never written; the CLI exits non-zero if any puzzle failed and prints token usage and estimated cost for the batch.
2. **Review.** Open the new `puzzles/NNN.json` files and play them (`pnpm dev` at the repo root, `/conexiones/rompecabezas/NNN`). `generation/NNN.meta.json` has every attempt: prompts and model versions, the solver's report, reconciliation, judge verdict, scores, feedback sent back, usage, cost and latency. Delete a puzzle file and its meta file if you reject it by hand; never renumber.
3. **Publish.** `pnpm publish-puzzles` stages only `puzzles/` and `generation/`, commits with the puzzle numbers and pushes the current branch (never force). Merge to `main` to deploy.

Other flags: `--dry-run` runs everything and writes nothing; `--mock` replays fixture responses with no API calls (implies `--dry-run`); `--model`, `--architect-model`, `--solver-model`, `--judge-model`, `--judge-mode always|on-uncertainty|never`; `--config <path>`.

## Configuration (`config.json`)

| Key                                  | Meaning                                                                                                                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `batchSize`, `maxAttempts`           | Defaults for `--count` and `--max-attempts`                                                                                                                            |
| `roles.<architect\|solver\|judge>`   | `model`, `effort`, `maxTokens`, `promptVersion` (file `prompts/<role>.<version>.md`); judge also has `mode`                                                            |
| `scoring.weights`                    | Percent weights per dimension (linguistic validity, solution uniqueness, misdirection quality, category originality, difficulty progression, vocabulary accessibility) |
| `scoring.acceptance`                 | `minTotal` and optional `minPerDimension` floors                                                                                                                       |
| `scoring.hardReject`                 | Which criteria reject regardless of score; `trustSolverFlagsWithoutJudge` decides what happens when the judge is off                                                   |
| `validation.accentVariants`          | `reject` (default, matches the app validator) or `warn` for SI/SÍ-style pairs                                                                                          |
| `pricing`                            | USD per million tokens per model, used for the cost estimate                                                                                                           |
| `output`, `shuffleSeedSalt`, `paths` | Fixed `language`/`difficulty` values, seed for the reproducible board shuffle, output folders                                                                          |

## Development

```sh
pnpm test        # vitest, mocked provider
pnpm typecheck   # tsc --noEmit
pnpm lint:fix    # biome check --write
```

Layout: `src/schema` (zod schemas and types), `src/validation` (normalization, structural checks), `src/generation` (architect request, feedback), `src/evaluation` (solver request, reconciliation, judge, scoring), `src/provider` (provider interface, Anthropic SDK implementation, mock, pricing), `src/persistence`, `src/pipeline`, `src/cli`.
