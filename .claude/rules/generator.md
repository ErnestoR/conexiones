---

paths:

- "tools/puzzle-pipeline/**"
- "generation/**"

---

# The puzzle generator

[Its README](../../tools/puzzle-pipeline/README.md) has the commands and how it all works. Read only the section you need: [dates](../../tools/puzzle-pipeline/README.md#dates), [themed](../../tools/puzzle-pipeline/README.md#themed-puzzles), [pictograms](../../tools/puzzle-pipeline/README.md#pictogram-puzzles), [kids](../../tools/puzzle-pipeline/README.md#kids-puzzles), [clues](../../tools/puzzle-pipeline/README.md#clues), [no repeats](../../tools/puzzle-pipeline/README.md#no-repeats), [configuration](../../tools/puzzle-pipeline/README.md#configuration-configjson).

## Making puzzles

- On a branch. `pnpm schedule:puzzles` shows the days to fill, `--from` or `--date` says which. A real run uses the owner's Claude plan, so make only what was asked for; `--mock` tries the program without a call.
- For many at once, start several runs in the same copy of the repo, each with its own `--date`: a lock keeps their days and numbers apart. Runs in different copies clash.
- Kids puzzles need `--audience kids`, with `--tiles text` one day and `--tiles pictogram` the next. A holiday's puzzle has its `--theme` and `--date`, and `--judge-mode always`.
- Read every new puzzle and its clues against "Quality" in [puzzle-files.md](./puzzle-files.md). For kids, ask of each tile if a child would say that word or name that picture so.
- To turn one down, delete its file in `puzzles/` and its `.meta.json`, never renumber the others, and run `reject-idea` if the idea was the problem. That list is public: no answer of a puzzle that stays.
- `publish-puzzles` commits and pushes. Merge before the first of their days starts.
- `--replace-all` replaces the published puzzles: only the owner decides that.

## Changing the generator

- The rules of a puzzle come from the game through `src/game.ts`; write no second copy here. Here are only the checks on a model's answer, repeats, room on a small phone and scoring.
- **The blind solver knows what a player sees and no more:** the 16 entries in capitals and a theme's name. Never the tier, categories, clues, labels, decoys, a `--subject` or earlier puzzles.
- Clues are written last, once a puzzle is accepted, so that neither the solver nor the judge sees them.
- A rejected candidate is never written to `puzzles/`, and a run that fails exits non-zero.
- Never edit a prompt that has been used: add `prompts/<name>.vN+1.md` and choose it in `config.json`. Each meta file records the version and hash that it ran with.
- The tier is the pipeline's, stamped on the file whatever the architect says.
- Repeats and rejected ideas count apart for kids puzzles and ordinary ones, and only new candidates are checked.
- What is known about a run (attempts, scores, cost) goes to `generation/`, never into the puzzle file. Paths in it start at the repo root (`repoPath`) and errors say `~` for the home folder (`describeError`).
- `ANTHROPIC_API_KEY` comes from the shell or a gitignored `.env`.
- Tests never call a model. Run `pnpm -C tools/puzzle-pipeline check`; the root's `pnpm check` does not cover this package, and the check at the end of a chat runs it only for changes that are not committed yet.
