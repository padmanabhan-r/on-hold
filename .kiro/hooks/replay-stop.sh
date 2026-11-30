#!/bin/sh
# Kiro Stop hook: the Stop_Gate (call-engine Req 12.4, 12.5). When the agent ends a turn and
# the call-engine files under apps/server/ changed since they were last checked green, run the
# Replay_Runner and the six Safety_Properties. If either is red, print
# {"decision":"block","reason":...} naming the failing tests, so the agent keeps working.
# A counter keyed by session_id in $TMPDIR (as in design-check-stop.sh) blocks at most twice
# in a row; the third stop in a row is let through so the agent can stop and report.
input=$(cat)
dir="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$dir/../.." && pwd)"
tmp="${TMPDIR:-/tmp}"
session=$(printf '%s' "$input" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).session_id||"").replace(/[^A-Za-z0-9_-]/g,""))}catch{}})')
counter="$tmp/on-hold-replay-stop-${session:-none}"
green="$tmp/on-hold-replay-green"
# Kiro ledger: one line per run, counting the changed files under apps/server.
ledger() { printf '%s' "$input" | node "$root/.kiro/ledger/ledger.ts" hook replay-stop Stop "$1" "$(git -C "$root" status --porcelain --untracked-files=all -- apps/server 2>/dev/null | grep -c .)"; }
# What apps/server holds now: the committed tree, the uncommitted changes and new files.
print=$(cd "$root" && {
  git rev-parse HEAD:apps/server 2>/dev/null
  git diff HEAD -- apps/server 2>/dev/null
  git ls-files --others --exclude-standard -- apps/server 2>/dev/null | while read -r f; do shasum "$f"; done
} | shasum | cut -d' ' -f1)
if [ -f "$green" ] && [ "$(cat "$green")" = "$print" ]; then
  rm -f "$counter"
  ledger pass
  exit 0
fi
report=$(sh "$dir/replay-run.sh" gate)
if [ $? -eq 0 ]; then
  printf '%s' "$print" > "$green"
  rm -f "$counter"
  ledger pass
  exit 0
fi
blocks=$(cat "$counter" 2>/dev/null || echo 0)
if [ "$blocks" -ge 2 ]; then
  rm -f "$counter"
  ledger finding
  exit 0
fi
echo $((blocks + 1)) > "$counter"
printf '%s' "$report" | node -e '
let s = "";
process.stdin.on("data", d => s += d).on("end", () => {
  const reason = s.trim() + "\nThe call-engine replay or a safety property is red. Fix the code (never the test) before finishing, or say in the reply why it stands.";
  process.stdout.write(JSON.stringify({ decision: "block", reason }));
});
'
ledger blocked
exit 0
