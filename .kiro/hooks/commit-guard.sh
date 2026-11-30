#!/bin/sh
# Kiro PreToolUse hook on shell tools: the Commit_Guard (call-engine Req 12.2).
# Kiro sends the tool call as JSON on stdin; scripts/commit-guard.ts reads it. A command
# that doesn't run `git commit` passes at once. Before a commit it checks what the commit
# would hold and, on a .env file, an unmasked phone number or a key- or token-shaped
# value, exits 2 with one line on stderr naming the file (never the value). On a Pre Tool
# Use hook, a non-zero exit blocks the tool call and sends stderr to the agent.
root="$(cd "$(dirname "$0")/../.." && pwd)"
input=$(cat)
line=$(printf '%s' "$input" | node "$root/scripts/commit-guard.ts" 2>&1 >/dev/null)
code=$?
[ -n "$line" ] && printf '%s\n' "$line" >&2
# Kiro ledger: one line per commit checked, with the reason class of a block only.
case "$input" in *commit*) printf '%s' "$input" | GUARD_LINE="$line" node "$root/.kiro/ledger/ledger.ts" commit-guard "$code" ;; esac
exit $code
