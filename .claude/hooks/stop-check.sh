#!/usr/bin/env bash
# Stop hook. When source files changed since the last commit, runs `pnpm check`
# (typecheck + lint + tests). A failure blocks the stop and reports the output.
set -u
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
[ -d node_modules ] || exit 0

input=$(cat)
case "$input" in *'"stop_hook_active":true'*) exit 0 ;; esac

changed=$(git status --porcelain -- src scripts puzzles CLAUDE.md .claude/rules package.json tsconfig.json vite.config.ts biome.json biome.jsonc 2>/dev/null)
[ -n "$changed" ] || exit 0

out=$(pnpm check 2>&1) && exit 0
printf 'pnpm check failed. Fix before stopping:\n%s\n' "$(printf '%s\n' "$out" | tail -n 60)" >&2
exit 2
