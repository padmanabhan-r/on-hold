# phone-menu-maps

A Kiro power, in the [Agent Plugins](https://agent-plugins.org/specification) format, for reading On Hold's phone menu maps.

- `plugin.json`: the manifest and its activation keywords.
- `mcp.json`: the `on-hold-calls` MCP server, run with `node ${PLUGIN_ROOT}/server/on-hold-calls.mjs`. It needs Node (On Hold builds with Node 24) and nothing else.
- `server/on-hold-calls.mjs`: the server, bundled from `tools/mcp-on-hold-calls/src` by `node tools/mcp-on-hold-calls/bundle.ts`. Don't edit it by hand.
- `skills/reading-menu-maps/SKILL.md`: how to read a menu map: nodes, branch status, trust and routes.

Install it in Kiro from **Powers → Add Custom Power → Import power from a folder**, and pick this folder. The server reads only the recorded calls bundled into it, so it works in any workspace. The demo company in them is fictional and its agent is simulated.
