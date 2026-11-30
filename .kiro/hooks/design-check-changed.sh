#!/bin/sh
# Kiro UserPromptSubmit / PreTaskExec hook: run the Impeccable design detector on the UI files
# under apps/web that git reports as changed (modified, staged or untracked), and print one
# short line per finding. Prints nothing when there is nothing to report, so a clean tree adds
# nothing to the chat. These two triggers forward a command's output into the chat; PostFileSave
# and PostToolUse don't (checked by hand), which is why this hook exists alongside design-check.
input=$(cat) # Kiro sends the event as JSON on stdin; only the ledger reads it, for its trigger

root="$(cd "$(dirname "$0")/../.." && pwd)"
# Kiro ledger: one line per run (ON_HOLD_LEDGER=off when design-check-stop.sh runs this).
ledger() { printf '%s' "$input" | node "$root/.kiro/ledger/ledger.ts" hook design-check-changed UserPromptSubmit "$1" "$(git -C "$root" status --porcelain --untracked-files=all -- apps/web 2>/dev/null | grep -cE '\.(tsx|css|html)"?$')"; }
web="$root/apps/web"
detector="$root/.kiro/skills/impeccable/scripts/impeccable"
[ -d "$web" ] || { ledger pass; exit 0; }

json=$(cd "$web" && "$detector" detect --json --changed 2>/dev/null)
[ -n "$json" ] || { ledger pass; exit 0; }

report=$(printf '%s' "$json" | node -e '
let s = "";
process.stdin.on("data", d => s += d).on("end", () => {
  let found;
  try { found = JSON.parse(s); } catch { return; }
  if (!Array.isArray(found) || found.length === 0) return;
  const rel = f => f.replace(process.argv[1] + "/", "");
  const max = 10;
  const files = new Set(found.map(f => f.file)).size;
  console.log(`design-check: ${found.length} finding(s) in ${files} changed UI file(s) under apps/web`);
  for (const f of found.slice(0, max)) {
    const fix = (f.description || "").split(/(?<=\.)\s/).pop();
    console.log(`  ${rel(f.file)}:${f.line} [${f.antipattern}] ${fix}`);
  }
  if (found.length > max) console.log(`  ...and ${found.length - max} more: run impeccable detect --changed in apps/web`);
});
' "$root")
if [ -n "$report" ]; then printf '%s\n' "$report"; ledger finding; else ledger pass; fi
exit 0
