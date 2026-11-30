---
name: reading-menu-maps
description: Read an On Hold phone menu map (a company's menu tree) and explain it - its nodes, branches, branch status, trust score and saved routes. Use when asked how a call reached a department, which keys a saved route presses, or why a route is or isn't trusted.
---

# Reading a phone menu map

A menu map is one company's phone menu as a tree, built by merging every call to that company. The `on-hold-calls` MCP server in this power answers with plain text. All four of its tools only read.

## Step 1: Find the calls

Call `list_calls`. Each line gives a call id, what happened on it, the company id, the date (or "scripted, no date"), the length, and whether it holds call events or only heard lines. Only calls with call events are merged into the tree.

The demo company, Cobweb Lane Power and Light (`demo-helpline`), is fictional and its agent is simulated. Say so whenever you name them.

## Step 2: Read the tree

Call `menu_tree` with the company id. Each indented line is one branch:

```
connect -> menu "To report a power cut ... press 3." (confidence 0.94, current)
  offers: 1 Report a power cut or flickering lights; 2 Billing and refunds (taken); 3 Your meter is moving on its own
  key 2 -> menu "Billing and refunds. ..." (confidence 0.91, current)
```

- **Nodes.** `start` is the moment the call connects. A `menu` node is a prompt the menu spoke, as speech-to-text heard it. An `outcome` node is how a branch ended: `queue` (on hold), `person` (a person answered), `message` (told to call back or go online), `cut_off` (the line dropped) or `unknown`. Labels in brackets, such as `[refunds]`, are the departments a node serves.
- **Branches.** Each line starts with the action that led to the node: `connect` (only from `start`), `key 2` (keys pressed), `say "..."` (speech, only when the menu demanded it) or `wait`.
- **Offers.** The options the prompt read out, parsed from its text. `(taken)` marks the keys some call pressed. An option that isn't taken has never been tried, so nothing is known about where it leads.
- **Confidence.** How sure speech-to-text, or the model that judged the outcome, was about that node: 0 to 1.

## Step 3: Read branch status

When two calls take the same action from the same node and hear different things, the menu has changed. Both branches are kept. One is `current`, what the menu does today; the others are `superseded`. The current branch is chosen in this order:

1. A branch to a menu or a known outcome (`queue`, `person`, `message`) beats one to `cut_off` or `unknown`.
2. Then the branch confirmed most recently wins.
3. Then the smaller node id, so the choice never depends on the order calls were merged.

Status is worked out each time the tree is read and never stored.

## Step 4: Read the saved route

Call `saved_route` with the company id, and a `goal` such as `refunds` if you want a department other than the one the latest call aimed for. The answer gives:

- the keys the route presses, in order;
- a one-line reason: each key with the option it chose, and the node it reached;
- the actions (`connect` is left out) and whether they are keys and waits only;
- the trust score.

A route follows current branches only, from `start` to a node labelled with the goal. When several do, the one confirmed most recently wins, then the longer one. "No saved route" means no call reached a node with that label, or every branch that did is now superseded.

## Step 5: Read the trust score

```
trust = c × H / (H + age)
```

`c` is the lowest confidence of any node on the route, `age` is the time since the route was last confirmed and `H` is 30 days. A route confirmed just now scores `c`; one last confirmed 30 days ago scores half of that. The On Hold call engine replays a saved route by itself only when it is keys only and its trust is at least 0.5; otherwise it works through the menu again and the new call refreshes the map.

The recorded demo calls carry no date, so `saved_route` reads their trust at the route's own last confirmation and says that no age is counted.

## Rules

- Never ask for, guess or repeat a phone number. Companies are named by id.
- Quote prompt text as the tools give it. It is what speech-to-text heard, not a script.
- Don't invent branches: an option that isn't `(taken)` has no known destination.
