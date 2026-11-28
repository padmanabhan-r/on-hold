#!/bin/sh
# Kiro Stop hook: when the agent finishes a turn, run the Impeccable design detector on the
# changed UI files under apps/web. If it finds something, it asks the agent for one more turn
# to deal with it (on Stop, decision "block" means "keep working"). Silent when clean.
# PostFileSave and PostToolUse fire but their output never reaches the agent in the IDE (tried
# stdout with exit 0, stderr with exit 1 and 2), so this is how findings reach the agent before
# the user reads the reply. The same report is sent at most once per session, so a finding the
# agent leaves standing on purpose can't loop.
input=$(cat)
dir="$(cd "$(dirname "$0")" && pwd)"
report=$(printf '' | sh "$dir/design-check-changed.sh")
[ -n "$report" ] || exit 0
session=$(printf '%s' "$input" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).session_id||"").replace(/[^A-Za-z0-9_-]/g,""))}catch{}})')
stamp="${TMPDIR:-/tmp}/on-hold-design-stop-${session:-none}"
sum=$(printf '%s' "$report" | shasum | cut -d' ' -f1)
[ -f "$stamp" ] && [ "$(cat "$stamp")" = "$sum" ] && exit 0
printf '%s' "$sum" > "$stamp"
printf '%s' "$report" | node -e '
let s = "";
process.stdin.on("data", d => s += d).on("end", () => {
  const reason = s.trim() + "\nFix these before finishing, or say in the reply why one stands.";
  process.stdout.write(JSON.stringify({ decision: "block", reason }));
});
'
exit 0
