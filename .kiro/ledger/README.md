# Kiro ledger

What Kiro's hooks did on this repository, one JSON line per run. The ledger is committed, so `pnpm kiro:counts` and `docs/kiro.md` can count it.

`ledger.ts` is the only writer. Every field holds a closed value, checked before the line is written: a time the writer makes, a hook named by an existing `.kiro/hooks/<hook>.sh`, or a trigger, outcome, reason class or rule id from a fixed list. No field holds free text, so no line can hold a phone number, a key or a file's contents. `scripts/test/kiro-ledger.test.ts` proves it, and checks every committed line.

## `hooks.jsonl`

```json
{"time":"2026-11-30T21:20:04.512Z","hook":"commit-guard","trigger":"PreToolUse","outcome":"blocked","files":3,"reason":"phone-number"}
```

| Field | Values |
| --- | --- |
| `time` | When the hook ran, UTC, to the millisecond |
| `hook` | The hook script's name: `commit-guard`, `design-check`, `design-check-changed`, `design-check-stop`, `replay-on-save`, `replay-stop`, `review-ledger` |
| `trigger` | The event's `hook_event_name` when it is a known trigger, else the trigger in the hook's JSON file |
| `outcome` | `pass`: clean. `finding`: it reported something and let the work go on. `blocked`: it stopped a commit, or kept the agent working at Stop |
| `files` | How many files the run looked at (see below) |
| `reason` | Only on a blocked commit: `env-file`, `phone-number`, `key-shaped`, or `unreadable` when the guard couldn't read the staged files |

What `files` counts, per hook:

- `commit-guard`: the files the commit would hold. Only runs that check a `git commit` on this repository are logged; the guard passes every other shell command at once.
- `design-check`: the saved UI file, 1 (0 when the event named none).
- `design-check-changed` and `design-check-stop`: the changed `.tsx`, `.css` and `.html` files under `apps/web`.
- `replay-on-save`: the saved file, 1.
- `replay-stop`: the changed files under `apps/server`.
- `review-ledger`: 0.

## `reviews.jsonl`

```json
{"time":"2026-11-30T21:31:40.077Z","agent":"safety-reviewer","verdict":"none"}
{"time":"2026-11-30T21:40:12.930Z","agent":"safety-reviewer","verdict":["S18","K1"]}
```

`verdict` is `none`, the rule ids the safety reviewer cited (`S1` to `S23` from `safety.md`, `P1`, `K1`), or `unparsed` when its reply was neither. Its sentences, the diff and file names are never kept.

The `review-ledger` hook (PostToolUse on sub-agent calls) writes a line whenever any chat runs the safety reviewer. To log a review by hand:

```sh
node .kiro/ledger/ledger.ts review-verdict none
node .kiro/ledger/ledger.ts review-verdict S18,K1
```

`ON_HOLD_LEDGER=off` turns the writer off for one command. It never fails a hook: on any problem it writes nothing and exits 0.
