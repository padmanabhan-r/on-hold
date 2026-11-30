#!/bin/sh
# Kiro PostFileSave hook: the Replay_Hook (call-engine Req 12.3). When a file under
# apps/server/src/ or apps/server/test/fixtures/ is saved, run the Replay_Runner and print
# its summary; replay-on-save.json writes it to /tmp/on-hold-replay.log, as design-check.json
# does for the design detector. PostFileSave output does not reach the chat (see
# design-check-stop.sh), so the Stop_Gate is what makes a red replay stop the agent.
input=$(cat) # Kiro sends the event as JSON on stdin; the matcher already chose the file, and the ledger reads its trigger
dir="$(cd "$(dirname "$0")" && pwd)"
printf '%s replay-on-save\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
sh "$dir/replay-run.sh" replay
# Kiro ledger: one line per run.
if [ $? -eq 0 ]; then outcome=pass; else outcome=finding; fi
printf '%s' "$input" | node "$dir/../ledger/ledger.ts" hook replay-on-save PostFileSave "$outcome" 1
exit 0
