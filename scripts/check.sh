#!/bin/sh
# Every check a pull request has to pass. CI runs this file too.
#   scripts/check.sh            with the Claude Code on this machine
#   scripts/check.sh 2.1.295    with another version, installed in a temporary folder
cd "$(dirname "$0")/.." || exit 1

if [ -n "$1" ]; then
  at="${TMPDIR:-/tmp}/cc-graph-claude/$1"
  [ -x "$at/node_modules/.bin/claude" ] && [ "$1" != latest ] || npm install --silent --no-audit --no-fund --prefix "$at" "@anthropic-ai/claude-code@$1" || exit 1
  export PATH="$at/node_modules/.bin:$PATH" CLAUDE_CONFIG_DIR="$at/config" DISABLE_AUTOUPDATER=1
fi
echo "Claude Code: $(claude --version)"

failed=
run() {
  echo "== $*"
  "$@" || failed="$failed
  $*"
}
run npx -y -p typescript@5 tsc -p .
run claude plugin test
run node scripts/check-calls.mjs
run node scripts/check-links.mjs
for hook in scripts/hooks/*.py; do run python3 "$hook" --test; done
run python3 scripts/hooks/block_private_text.py --files
# Claude Code writes these two for each machine and nothing here needs them. Fails on, and prints, a tracked one.
run sh -c '! git ls-files .claude-plugin/types/claude-code-mcp .claude-plugin/types/claude-code-tools | grep .'
run node scripts/trace.mjs --test
# CI has a workflow for this one, which knows what the pull request closes.
[ -n "$CI" ] || run node scripts/trace.mjs --check

[ -z "$failed" ] || { echo "FAILED:$failed"; exit 1; }
echo "All checks passed."
