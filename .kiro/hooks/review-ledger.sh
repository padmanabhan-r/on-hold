#!/bin/sh
# Kiro PostToolUse hook on sub-agent calls: when the sub-agent was the safety reviewer,
# append its verdict ("none", or the rule ids it cites) to .kiro/ledger/reviews.jsonl and
# one run to hooks.jsonl. Any other sub-agent is ignored. Only rule ids are kept, never the
# reviewer's sentences, the diff or a file name. Prints nothing and never blocks.
dir="$(cd "$(dirname "$0")" && pwd)"
node "$dir/../ledger/ledger.ts" review
exit 0
