#!/usr/bin/env bash
# PostToolUse hook (Edit|Write). Formats and lints the edited file with Biome,
# and re-validates puzzle data when it changes. Exits 2 so Claude sees errors.
set -u
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
[ -d node_modules ] || exit 0

file=$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write(j.tool_input?.file_path??"")}catch{}})')
[ -n "$file" ] || exit 0
case "$file" in
  "$PWD"/*) rel=${file#"$PWD"/} ;;
  /*) exit 0 ;;
  *) rel=$file ;;
esac
[ -f "$rel" ] || exit 0

status=0
case "$rel" in
  *.ts|*.tsx|*.js|*.mjs|*.json|*.jsonc|*.css)
    out=$(pnpm exec biome check --write --no-errors-on-unmatched "$rel" 2>&1) || { status=2; printf '%s\n' "$out" >&2; }
    ;;
esac
case "$rel" in
  puzzles/*.json|src/data/*)
    out=$(pnpm validate:puzzles 2>&1) || { status=2; printf '%s\n' "$out" >&2; }
    ;;
esac
exit $status
