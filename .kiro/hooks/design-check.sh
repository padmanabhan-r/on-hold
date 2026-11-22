#!/bin/sh
# Kiro PostFileSave hook: run the Impeccable design detector on the saved UI file
# and print one short line per finding. Prints nothing when the file is clean.
# Kiro passes the event as JSON on stdin, including "file_path".
# Uses the skill's own launcher (same engine as `npx impeccable`, no npm lookup).

root="$(cd "$(dirname "$0")/../.." && pwd)"
detector="$root/.kiro/skills/impeccable/scripts/impeccable"

file=$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).file_path||"")}catch{}})')
[ -n "$file" ] && [ -f "$file" ] || exit 0

json=$("$detector" detect --json "$file" 2>/dev/null)
[ -n "$json" ] || exit 0

printf '%s' "$json" | node -e '
let s = "";
process.stdin.on("data", d => s += d).on("end", () => {
  let found;
  try { found = JSON.parse(s); } catch { return; }
  if (!Array.isArray(found) || found.length === 0) return;
  const rel = f => f.replace(process.argv[1] + "/", "");
  const max = 8;
  console.log(`design-check: ${found.length} finding(s) in ${rel(found[0].file)}`);
  for (const f of found.slice(0, max)) {
    const fix = (f.description || "").split(/(?<=\.)\s/).pop();
    console.log(`  line ${f.line} [${f.antipattern}] ${fix}`);
  }
  if (found.length > max) console.log(`  ...and ${found.length - max} more: run impeccable detect on the file`);
});
' "$root"
exit 0
