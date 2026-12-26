#!/bin/sh
# Every check a pull request has to pass. CI runs this file too.
#   scripts/check.sh            with the Claude Code on this machine
#   scripts/check.sh <version>  with another version, installed in a temporary folder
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
# The one check that sees what is painted. It reads the screen with a Python package, which gets a folder of its own.
pyte="${TMPDIR:-/tmp}/cc-graph-claude/pyte-0.8.2"
[ -x "$pyte/bin/python" ] && "$pyte/bin/python" -c 'import pyte' 2>/dev/null || { python3 -m venv "$pyte" && "$pyte/bin/pip" install --quiet --disable-pip-version-check pyte==0.8.2; }
run "$pyte/bin/python" scripts/terminal-check.py
run node scripts/check-links.mjs
for hook in scripts/hooks/*.py; do run python3 "$hook" --test; done
run python3 scripts/hooks/block_private_text.py --files
# Claude Code writes these two for each machine and nothing here needs them. Fails on, and prints, a tracked one.
run sh -c '! git ls-files .claude-plugin/types/claude-code-mcp .claude-plugin/types/claude-code-tools | grep .'
# A script that opens a file for writing before it reads it leaves it empty. Recordings of empty output are meant to be.
run sh -c '! git ls-files -- . ":!fixtures" | while IFS= read -r f; do [ -s "$f" ] || echo "empty: $f"; done | grep .'
run node scripts/trace.mjs --test
# CI has a workflow for this one, which knows what the pull request closes.
[ -n "$CI" ] || run node scripts/trace.mjs --check

[ -z "$failed" ] || { echo "FAILED:$failed"; exit 1; }
echo "All checks passed."
