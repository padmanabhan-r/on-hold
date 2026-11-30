# on-hold-calls MCP server

A read-only MCP server, over stdio, for the calls On Hold has recorded and the phone menu maps merged from them. Kiro uses it while building On Hold; the running app never does.

| Tool | Arguments | Answers |
| --- | --- | --- |
| `list_calls` | `companyId` (optional) | Each call's id, title, company, date, length and event count |
| `call_events` | `callId` | One call's events in order, each with its time from the start of the call |
| `menu_tree` | `companyId` | The company's menu tree as an indented outline, merged with `@on-hold/menu-map` |
| `saved_route` | `companyId`, `goal` (optional) | The keys the saved route presses, a one-line reason and its trust score |

All four only read. None dials, writes or opens a network connection.

## Where the calls come from

`src/source.ts` defines `CallSource`, the one interface the tools read through. Today there is one source, the recordings in `packages/protocol/src/recordings`:

- `first-recording-joined` and `first-recording-missed`: the scripted demo call (`FIRST_RECORDING`) with each of its endings. These carry Call_Events, so they are merged into the menu tree.
- `demo-press-2-then-1-hold-then-agent`: the proof call to the demo helpline on 30 Nov 2026 (`DEMO_HELPLINE_CALL`). It holds what was heard, the silences and the planned keys. Speech-to-text gave it no confidence values, so it is listed and its events shown, but it is not merged into the tree.

The server's own Call_Records are held in memory inside the server process until deploy, so no other process can read them. When they move to DynamoDB, a second `CallSource` reads them and the tools stay as they are.

The demo company, Cobweb Lane Power and Light, is fictional and its agent is simulated. No phone number appears in any call or answer.

## Run it

```sh
node tools/mcp-on-hold-calls/src/server.ts
```

Node 24 runs the TypeScript directly. The server has no dependencies beyond Node and the two workspace packages it imports by path. It speaks the initialize-handshake protocol (`2025-11-25` and earlier revisions): one JSON-RPC message per line on stdin, one reply per line on stdout.

The phone-menu-maps power (`powers/phone-menu-maps/`) carries a bundled copy, `server/on-hold-calls.mjs`, so it runs outside this repository. After changing the source, rebuild it:

```sh
node tools/mcp-on-hold-calls/bundle.ts
```

## Tests

`scripts/test/mcp-on-hold-calls.test.ts` checks each tool against the recordings, the JSON-RPC handling and a whole stdio session. `scripts/test/phone-menu-maps-power.test.ts` runs the same session against the bundle and fails if it is out of date. Both run in `pnpm test`.
