#!/usr/bin/env bash
# Stop hook. When files changed since the last commit, runs the checks that
# cover them: `pnpm check` for the site, and the generator's own for
# `tools/puzzle-pipeline/`. A failure blocks the stop and reports the output.
set -u
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
[ -d node_modules ] || exit 0

input=$(cat)
case "$input" in *'"stop_hook_active":true'*) exit 0 ;; esac

changed() { [ -n "$(git status --porcelain -- "$@" 2>/dev/null)" ]; }

status=0
check() {
  local out
  out=$("$@" 2>&1) && return
  printf '%s failed. Fix before stopping:\n%s\n' "$*" "$(printf '%s\n' "$out" | tail -n 60)" >&2
  status=2
}

if changed src scripts puzzles CLAUDE.md .claude/rules package.json tsconfig.json vite.config.ts vitest.config.ts biome.json biome.jsonc; then
  check pnpm check
fi
if changed tools/puzzle-pipeline; then
  check pnpm -C tools/puzzle-pipeline check
fi
exit $status
