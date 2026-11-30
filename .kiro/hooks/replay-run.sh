#!/bin/sh
# Runs part of the server's test suite and prints one summary line, then one line per
# failing test. Exit 0 when green, 1 when anything failed or the run broke.
#   replay-run.sh replay   the Replay_Runner (apps/server/test/replay)
#   replay-run.sh gate     the Replay_Runner, the six Safety_Properties and their regressions
# Shared by the Replay_Hook (replay-on-save.sh) and the Stop_Gate (replay-stop.sh). No keys,
# no network: the replays and properties use fakes at the providers/ boundary.
root="$(cd "$(dirname "$0")/../.." && pwd)"
case "$1" in
  replay) label="replay"; filters="test/replay/" ;;
  gate) label="replay and safety properties"; filters="test/replay/ test/safety.property.test.ts test/regressions/" ;;
  *) echo "usage: replay-run.sh replay|gate" >&2; exit 2 ;;
esac
out="${TMPDIR:-/tmp}/on-hold-replay-$$.json"
# shellcheck disable=SC2086 # the filters are separate words on purpose
(cd "$root" && pnpm --silent exec vitest run --project server $filters --reporter=json --outputFile="$out" > /dev/null 2>&1)
node -e '
const fs = require("node:fs");
const [file, label] = process.argv.slice(1);
let report;
try { report = JSON.parse(fs.readFileSync(file, "utf8")); } catch { console.log(`${label}: the test run broke before it reported`); process.exit(1); }
fs.rmSync(file, { force: true });
const tests = report.testResults.flatMap((f) => f.assertionResults.map((t) => ({ ...t, file: f.name })));
const failed = tests.filter((t) => t.status === "failed");
const broken = report.testResults.filter((f) => f.status === "failed" && f.assertionResults.length === 0);
if (failed.length === 0 && broken.length === 0 && tests.length > 0) { console.log(`${label}: ${tests.length} of ${tests.length} passed`); process.exit(0); }
console.log(`${label}: ${failed.length + broken.length} failed, ${tests.length - failed.length} of ${tests.length} passed`);
for (const t of failed) {
  const why = (t.failureMessages[0] || "").split("\n").find((l) => l.trim() !== "") || "";
  console.log(`  FAIL ${t.fullName}: ${why.slice(0, 300)}`);
}
for (const f of broken) console.log(`  FAIL ${f.name.replace(/^.*apps\/server\//, "")}: ${(f.message || "did not run").split("\n")[0]}`);
process.exit(1);
' "$out" "$label"
