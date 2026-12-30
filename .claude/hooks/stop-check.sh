#!/usr/bin/env bash
# Stop hook. When files changed since the last commit, runs the checks that
# cover them: `pnpm check` for the site, or only the test of the agents' docs,
# and the generator's own for it and for what it uses of the site. It does not
# see what is committed. A failure blocks the stop and reports the output.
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

if changed src scripts puzzles package.json tsconfig.json vite.config.ts vitest.config.ts biome.json biome.jsonc; then
  check pnpm check
elif changed CLAUDE.md AGENTS.md .claude/rules .claude/skills; then
  check pnpm test scripts/agent-docs.test.ts
fi
if changed tools/puzzle-pipeline src/data src/components/wordWidth.ts; then
  check pnpm -C tools/puzzle-pipeline check
fi
exit $status
