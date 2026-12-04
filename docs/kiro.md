# How Kiro helped shape On Hold

On Hold places real phone calls to real companies, so the rules had to come before the code. Kiro is where those
rules live. Steering says what the product is and what it must never do. Specs turn each feature into requirements,
a design and a list of tasks. Hooks and an agent check the work as it happens. An MCP server and a power let Kiro
read the calls and the menus they mapped. A ledger keeps count.

Everything below is in the [`.kiro/`](../.kiro/) folder, and every number comes from the repository itself:

```sh
pnpm kiro:counts
```

```text
Kiro on On Hold, counted from the repository

Specs                 4 (feature 4)
  android-app         feature: 16 requirements, 69 acceptance criteria, 6 correctness properties
  call-engine         feature: 12 requirements, 142 acceptance criteria, 9 correctness properties
  menu-map            feature: 17 requirements, 182 acceptance criteria, 49 correctness properties
  pwa                 feature: 10 requirements, 81 acceptance criteria, 0 correctness properties
Requirements          55 (474 acceptance criteria)
Correctness props     64
Tests                 1115 tests defined (it, test, @Test) in 182 files (8 property test files, 2 replay test files)
Hooks                 8 (PostFileSave 2, PostToolUse 1, PreTaskExec 1, PreToolUse 1, Stop 2, UserPromptSubmit 1)
Steering files        7
Agents                1
MCP servers           1 in .kiro/settings/mcp.json (on-hold-calls)
MCP tools             4 (on-hold-calls)
Powers                1 (phone-menu-maps)
Commits               267

Kiro ledger (.kiro/ledger)
Hook runs             9 (9 pass, 0 finding, 0 blocked)
Blocks by reason      none
Safety reviews        0 (0 none, 0 citing rules)
```

The numbers grow with the repository; run the command for today's count.

## Steering: the rules every session starts from

Seven files in [`.kiro/steering/`](../.kiro/steering/), loaded into every Kiro session:

| File | What it holds |
|---|---|
| [`product.md`](../.kiro/steering/product.md) | What On Hold is, who it is for, the demo helpline, what is in and out of scope |
| [`safety.md`](../.kiro/steering/safety.md) | Who can be called, whose phone can be rung, the honesty notice, personal data, the Twilio account |
| [`tech.md`](../.kiro/steering/tech.md) | The stack, the call pipeline step by step, measured limits, cost and caps |
| [`structure.md`](../.kiro/steering/structure.md) | Where code, tests and fixtures live, and naming |
| [`testing.md`](../.kiro/steering/testing.md) | Property tests for the menu map, replayed calls for the call flow, and the rule that a call feature is done only after a real call |
| [`ui-design.md`](../.kiro/steering/ui-design.md) | The design steps every screen goes through |
| [`workflow.md`](../.kiro/steering/workflow.md) | Specs first, spikes for experiments, one small commit per task |

`safety.md` outranks everything else: "These rules outrank features, demos and deadlines."

## Specs: requirements, design, tasks

Four specs in [`.kiro/specs/`](../.kiro/specs/), each a `requirements.md` in EARS form, a `design.md` and a
`tasks.md`:

- [`menu-map`](../.kiro/specs/menu-map/): the phone menu as a tree that merges each call's path. Its correctness
  properties are tested with fast-check in [`packages/menu-map/test/`](../packages/menu-map/test/), and every shrunk
  counterexample is kept as a regression test.
- [`pwa`](../.kiro/specs/pwa/): the web app, its live map, hold timer and join moment.
- [`call-engine`](../.kiro/specs/call-engine/): the server that places the call, works the menu, waits on hold,
  tells a recording from a person and hands over. Its safety properties are written straight from `safety.md`:
  a number that breaks the dial rules is never dialled; the notice always plays before the user is connected; nothing is
  transcribed after the user joins; no call outlives its cap; a user never has two live calls; no full phone number
  reaches a log; the phone ring goes only to the caller's own verified number; and the call's audio reaches only the
  caller's own page, while nothing from a page reaches the call; and while the user has the line, On Hold leaves it
  alone. They run against the real engine in
  [`apps/server/test/`](../apps/server/test/), next to the replays of recorded demo calls.
- [`android-app`](../.kiro/specs/android-app/): the native Android app.

## Hooks: checks that run on their own

Eight hooks in [`.kiro/hooks/`](../.kiro/hooks/). Each is a small shell script Kiro runs on an event; the ones that
matter most can stop the agent.

| Hook | When it runs | What it does |
|---|---|---|
| [Commit guard](../.kiro/hooks/commit-guard.json) | Before any shell command | On a `git commit`, blocks the commit when a staged file is a `.env` file, or an added line holds an unmasked phone number or a key- or token-shaped value. It names the file, never the value. |
| [Replay and safety gate](../.kiro/hooks/replay-stop.json) | When the agent stops | If the call server changed, runs the recorded-call replays and the safety properties. If either fails, the agent gets another turn with the failing tests named. |
| [Replay on save](../.kiro/hooks/replay-on-save.json) | When a server or fixture file is saved | Runs the recorded-call replays and writes the result to a log. |
| [Design check on save](../.kiro/hooks/design-check.json) | When a web UI file is saved | Scans the file for design problems and logs them. |
| [Design check on changed files](../.kiro/hooks/design-check-changed.json) | Before each message | Scans the changed web UI files and puts a short summary in the chat. |
| [Design check before a task](../.kiro/hooks/design-check-task.json) | Before a spec task starts | The same scan, before the task's first edit. |
| [Design check when the agent stops](../.kiro/hooks/design-check-stop.json) | When the agent stops | If the scan finds something, the agent gets one more turn with the findings. |
| [Review ledger](../.kiro/hooks/review-ledger.json) | After a sub-agent call | When the sub-agent was the safety reviewer, writes its verdict to the ledger. |

## The safety reviewer

[`.kiro/agents/safety-reviewer.md`](../.kiro/agents/safety-reviewer.md) is a custom agent that reads a diff against
every rule in `safety.md` and names each break by rule, file and line, or says "none". It can only read: its
permissions deny writing files and running commands, and deny reading `.env`.

## The MCP server and the power

[`tools/mcp-on-hold-calls/`](../tools/mcp-on-hold-calls/) is a read-only MCP server over stdio with four tools:
`list_calls`, `call_events`, `menu_tree` and `saved_route`. It is set up for this workspace in
[`.kiro/settings/mcp.json`](../.kiro/settings/mcp.json). Asked for the demo company's saved route to refunds, it
answers:

```text
Saved route to "refunds" for Cobweb Lane Power and Light (demo-helpline), a fictional company: press 2, then 1.
Reason: key 2 for Billing and refunds, then key 1 for A refund, which reached a person, labelled refunds.
Keys: 2 1. Actions: key 2, key 1. Keys and waits only: yes.
Trust: 0.91, the lowest confidence on the route, read at its last confirmation (the recorded calls carry no date, so no age is counted).
```

And for the menu itself, `menu_tree` draws the demo company's menu as an outline:

```text
start
  connect -> menu "To report a power cut or flickering lights, press 1. For billing and refunds, press 2. If your meter is moving on its own, press 3." (confidence 0.94, current)
    offers: 1 Report a power cut or flickering lights; 2 Billing and refunds (taken); 3 Your meter is moving on its own
    key 2 -> menu "Billing and refunds. For a refund, press 1. To pay a bill, press 2. For a bill sent to a former resident who still haunts the house, press 3." (confidence 0.91, current)
      offers: 1 A refund (taken); 2 Pay a bill; 3 A bill sent to a former resident who still haunts the house
      key 1 -> outcome person [refunds] (confidence 0.97, current)
```

[`powers/phone-menu-maps/`](../powers/phone-menu-maps/) packages the same server with a short skill on reading a
menu map, as a Kiro power that installs from the folder and runs with nothing but Node.

## The ledger

[`.kiro/ledger/`](../.kiro/ledger/) gets one line each time a hook runs, and one line for each safety review. Every
field is a closed value, so no line can hold a phone number, a key or a file's contents, and a test checks every
committed line.
