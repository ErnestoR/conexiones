# Puzzle pipeline — implementation plan

Two-pass AI generation for Conexiones puzzles: architect → deterministic validation → blind solver →
reconciliation → editorial scoring → feedback retry. Self-contained in `tools/puzzle-pipeline/` (pnpm, strict TS, vitest).

## Repo footprint

| Path                                                 | Owner                  | Notes                                                           |
| ---------------------------------------------------- | ---------------------- | --------------------------------------------------------------- |
| `tools/puzzle-pipeline/**`                           | this package           | all code, prompts, config, tests, lockfile                      |
| `puzzles/NNN.json`                                   | shared output format   | written only by `pnpm generate`; ids continue from max id < 900 |
| `generation/NNN.meta.json`, `generation/runs/*.json` | this package           | all attempt metadata, never in the puzzle file                  |
| `.gitignore` (root)                                  | created only if absent | adds `.env`, `node_modules/`                                    |

Nothing else at the repo root is touched (the web app owns `package.json`, `src/`, `.github/`).

## Modules (`src/`)

- `config.ts` — loads `config.json`, validates with zod, applies CLI overrides (`--count`, `--max-attempts`, `--model`).
- `schema/` — zod schemas + inferred types: architect output, solver output, judge output, persisted puzzle, meta files.
- `generation/architect.ts` — builds the architect request (system = versioned `prompts/architect.vN.md`, user = task + avoid-lists; retry turns append the previous candidate and the editorial feedback). `generation/feedback.ts` turns failures into actionable text.
- `validation/normalize.ts` — entry normalization: NFC, trim, collapse inner whitespace, `toLocaleLowerCase("es")`. Accents are never stripped, so SI/SÍ and EL/ÉL stay distinct (they are reported as a warning, not an error).
- `validation/structural.ts` — deterministic checks (16 unique, 4 groups × 4, board = union of groups, each difficulty once, misdirection words on the board). Fails fast, no second LLM call.
- `shuffle.ts` — seeded, constrained shuffle (no 3 adjacent words from one group, ≤ 2 per row of 4). The pipeline overwrites the architect's `words` with it so the board is reproducible.
- `evaluation/solver.ts` — blind solver call: receives only the 16 words, uppercased as the app displays them (hides capitalization cues like LIMA/Lima). Separate system prompt, no architect context.
- `evaluation/reconcile.ts` — order-independent comparison (canonical sorted groups). Statuses: `exact`, `partial`, `unsolved`, `alternative-complete-solution` (solver proposes a structurally valid partition ≠ intended), `linguistically-invalid` (solver flags an intended category/expression).
- `evaluation/judge.ts` — optional editorial judge (gets intended solution + solver findings) to confirm alternative solutions / invalid categories and score dimensions. Mode: `always` | `on-uncertainty` | `never`.
- `evaluation/scoring.ts` — weighted 0–100 score from configurable weights, programmatic heuristics (judge scores override when present), hard-reject criteria, acceptance thresholds.
- `provider/` — `types.ts` (a `StructuredCompletionProvider` interface: one `complete(request)` returning typed output + usage + latency), `anthropic.ts` (official SDK, `client.messages.parse` with `zodOutputFormat`, adaptive thinking implied, explicit `effort`, system-prompt cache breakpoint), `pricing.ts` (cost from a config table), `mock.ts` (scripted responses for tests and `--mock`).
- `persistence/` — next id (ignores 900–999), atomic file writes, meta + run logs.
- `pipeline/` — `generatePuzzle` (attempt loop, structured `PuzzleFailure` when exhausted) and `runBatch` (N puzzles, usage/cost summary).
- `cli/generate.ts`, `cli/publish.ts`.

## Decisions and trade-offs

1. **Loose LLM schema, strict local validation.** The structured-output schema only fixes shapes and enums; counts/duplicates are checked in `validation/` so failures become feedback for the retry loop instead of SDK exceptions.
2. **Provider interface instead of SDK mocks.** Business logic never imports the SDK; tests inject a scripted provider. The real provider is thin and the only place with network I/O.
3. **Opus 5.6 for every role by default** (`claude-opus-5-6`, top-tier, 30-day retention required; configurable per role). Effort is set explicitly (`high` for architect/solver, `medium` for judge). No server-side refusal fallback: content is benign Spanish wordplay, a `refusal` stop is recorded as an attempt failure and retried, which keeps the request on the non-beta API surface.
4. **Non-streaming `messages.parse` with `max_tokens` 16000**: outputs are a few thousand tokens; the SDK's 10-minute timeout covers it, and `parse` validates the JSON for us.
5. **Judge runs only on uncertainty by default** (not exact match, alternative proposed, or linguistic flags) to keep cost per puzzle down; `always` is one config switch away.
6. **A proposed alternative partition is a hard reject only when confirmed** (by the judge, or by the solver alone when the judge is disabled). Partial solves (purple missed) are not failures; they feed `difficultyProgression`.
7. **Metadata is complete enough to replay**: every attempt stores request params, prompt versions, raw outputs, validation/reconciliation/scoring results, usage, cost and latency.

## Testing

vitest with the mock provider: duplicates, Unicode normalization (NFC vs NFD, SI/SÍ), missing/repeated group members, order-independent comparison, alternative complete solutions, partial matches, hard rejects, retry limits, invalid LLM output, provider failures, id continuation past 900–999, shuffle constraints.
8. **A solver partition counts as an alternative only when the solver commits to it**: `complete: true` and every non-intended group at confidence ≥ 0.5 (`MIN_ALTERNATIVE_GROUP_CONFIDENCE`). Otherwise a complete-but-wrong answer is a partial or unsolved board, which feeds difficulty scoring instead of triggering a hard reject.
9. **Accent-only pairs (SI/SÍ) are rejected by default** (`validation.accentVariants: "reject"`) because the app's own validator compares words ignoring accents; the duplicate check itself stays accent-preserving, and `"warn"` restores the brief's lenient behaviour.
