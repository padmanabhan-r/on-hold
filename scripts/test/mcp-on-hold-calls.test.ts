// The on-hold-calls MCP server (tools/mcp-on-hold-calls): each tool against
// the recordings in packages/protocol/src/recordings, the JSON-RPC handling,
// and one real stdio session with the server as a child process.
import { describe, expect, it } from 'vitest';
import { emptyTree, findRoute, merge } from '../../packages/menu-map/src/index.ts';
import { DEMO_HELPLINE_CALL, FIRST_RECORDING, toCallPath } from '../../packages/protocol/src/index.ts';
import { PROTOCOL_VERSIONS, handleMessage } from '../../tools/mcp-on-hold-calls/src/server.ts';
import { recordingsSource } from '../../tools/mcp-on-hold-calls/src/source.ts';
import { callEvents, listCalls, menuTree, savedRoute } from '../../tools/mcp-on-hold-calls/src/tools.ts';
import { phoneMatchesInLine } from '../phone-patterns.ts';
import { SESSION, stdioSession } from './support/mcp-session.ts';

const sources = [recordingsSource()];

function noPhoneNumbers(text: string): void {
  expect(text.split('\n').flatMap((line) => phoneMatchesInLine(line))).toEqual([]);
}

describe('list_calls', () => {
  it('lists the three recorded calls with their company, date and event count', () => {
    const result = listCalls(sources);
    expect(result.ok).toBe(true);
    const lines = result.text.split('\n');
    expect(lines[0]).toBe('3 call(s) from recordings:');
    expect(lines.slice(1).map((line) => line.split(':')[0])).toEqual([
      '- first-recording-joined',
      '- first-recording-missed',
      `- ${DEMO_HELPLINE_CALL.name}`,
    ]);
    const joinedCount = FIRST_RECORDING.main.length + FIRST_RECORDING.joined.length;
    expect(lines[1]).toContain(`scripted, no date; 57.5 s; ${joinedCount} call events.`);
    expect(lines[3]).toContain(`${DEMO_HELPLINE_CALL.recordedOn}; 93.6 s;`);
    noPhoneNumbers(result.text);
  });

  it('filters by company, and names the known companies for an unknown one', () => {
    expect(listCalls(sources, 'demo-helpline').text).toBe(listCalls(sources).text);
    expect(listCalls(sources, 'no-such-company')).toEqual({
      ok: false,
      text: 'No company "no-such-company". Known companies: demo-helpline.',
    });
  });
});

describe('call_events', () => {
  it("gives one line per Call_Event of the joined recording, with its offset", () => {
    const result = callEvents(sources, 'first-recording-joined');
    expect(result.ok).toBe(true);
    const lines = result.text.split('\n').slice(1);
    const lastMain = FIRST_RECORDING.main.at(-1)?.offsetMs ?? 0;
    const expected = [
      ...FIRST_RECORDING.main,
      ...FIRST_RECORDING.joined.map((entry) => ({ ...entry, offsetMs: lastMain + entry.offsetMs })),
    ];
    expect(lines).toHaveLength(expected.length);
    lines.forEach((line, i) => {
      const entry = expected[i];
      expect(line.trimStart().startsWith(`${((entry?.offsetMs ?? 0) / 1000).toFixed(1)} s  ${entry?.event.type}`)).toBe(true);
    });
    expect(lines[4]).toBe('   3.5 s  key_pressed      pressed 2: The caller wants a refund, and 2 is billing and refunds.');
  });

  it('gives the missed ending its apology and missed status', () => {
    const text = callEvents(sources, 'first-recording-missed').text;
    expect(text).toMatch(/assistant: "I'm sorry, the customer isn't available right now/);
    expect(text).toMatch(/call_ended\s+status missed/);
  });

  it("gives the proof call's heard lines, silences and planned keys in time order", () => {
    const result = callEvents(sources, DEMO_HELPLINE_CALL.name);
    const lines = result.text.split('\n').slice(1);
    const count = DEMO_HELPLINE_CALL.lines.length + DEMO_HELPLINE_CALL.silences.length + DEMO_HELPLINE_CALL.keys.length;
    expect(lines).toHaveLength(count);
    const times = lines.map((line) => Number.parseFloat(line));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(lines.filter((line) => line.includes('key_pressed'))).toEqual([
      '  23.0 s  key_pressed  pressed 2 (planned, answers DEMO_MAIN_MENU)',
      '  35.5 s  key_pressed  pressed 1 (planned, answers DEMO_BILLING_MENU)',
    ]);
    noPhoneNumbers(result.text);
  });

  it('names the known calls for an unknown id', () => {
    const result = callEvents(sources, 'no-such-call');
    expect(result.ok).toBe(false);
    expect(result.text).toContain('Known calls: first-recording-joined, first-recording-missed,');
  });
});

describe('menu_tree', () => {
  it('draws the tree merged from the recordings as an outline', () => {
    const result = menuTree(sources, 'demo-helpline');
    expect(result).toEqual({
      ok: true,
      text: [
        'Menu tree for Cobweb Lane Power and Light (demo-helpline), a fictional company, merged from 2 call(s); 1 call(s) without call events left out.',
        '4 nodes. Each line: the action taken, what it led to, its confidence and branch status.',
        'start',
        '  connect -> menu "To report a power cut or flickering lights, press 1. For billing and refunds, press 2. If your meter is moving on its own, press 3." (confidence 0.94, current)',
        '    offers: 1 Report a power cut or flickering lights; 2 Billing and refunds (taken); 3 Your meter is moving on its own',
        '    key 2 -> menu "Billing and refunds. For a refund, press 1. To pay a bill, press 2. For a bill sent to a former resident who still haunts the house, press 3." (confidence 0.91, current)',
        '      offers: 1 A refund (taken); 2 Pay a bill; 3 A bill sent to a former resident who still haunts the house',
        '      key 1 -> outcome person [refunds] (confidence 0.97, current)',
      ].join('\n'),
    });
  });

  it('has one outline line per node of the tree menu-map merges', () => {
    const start = emptyTree('demo-helpline');
    if (!start.ok) throw new Error('emptyTree failed');
    const path = toCallPath(recordingsSource().calls()[0]?.callEvents ?? []);
    if (path === null) throw new Error('no Call_Path');
    const merged = merge(start.value, path);
    if (!merged.ok) throw new Error('merge failed');
    const outline = menuTree(sources, 'demo-helpline').text.split('\n').slice(2);
    expect(outline.filter((line) => !line.trimStart().startsWith('offers:'))).toHaveLength(merged.value.tree.nodes.length);
  });

  it('refuses an unknown company', () => {
    expect(menuTree(sources, 'no-such-company').ok).toBe(false);
  });
});

describe('saved_route', () => {
  it('gives the keys menu-map finds, a one-line reason and the trust score', () => {
    const result = savedRoute(sources, 'demo-helpline');
    expect(result).toEqual({
      ok: true,
      text: [
        'Saved route to "refunds" for Cobweb Lane Power and Light (demo-helpline), a fictional company: press 2, then 1.',
        'Reason: key 2 for Billing and refunds, then key 1 for A refund, which reached a person, labelled refunds.',
        'Keys: 2 1. Actions: key 2, key 1. Keys and waits only: yes.',
        'Trust: 0.91, the lowest confidence on the route, read at its last confirmation (the recorded calls carry no date, so no age is counted).',
      ].join('\n'),
    });
    const start = emptyTree('demo-helpline');
    const path = toCallPath(recordingsSource().calls()[0]?.callEvents ?? []);
    if (!start.ok || path === null) throw new Error('no tree');
    const merged = merge(start.value, path);
    if (!merged.ok) throw new Error('merge failed');
    const route = findRoute(merged.value.tree, 'refunds', 0);
    expect(route.ok && route.value.kind === 'saved' ? route.value.actions : null).toEqual([
      { kind: 'key', keys: '2' },
      { kind: 'key', keys: '1' },
    ]);
  });

  it('takes a goal, and says when no call reached it', () => {
    expect(savedRoute(sources, 'demo-helpline', 'Refunds').text.split('\n')[0]).toContain('press 2, then 1.');
    expect(savedRoute(sources, 'demo-helpline', 'billing')).toEqual({
      ok: true,
      text: 'No saved route to "billing" for Cobweb Lane Power and Light (demo-helpline), a fictional company: no call has reached a node with that label.',
    });
    expect(savedRoute(sources, 'demo-helpline', ' ').ok).toBe(false);
  });
});

describe('the JSON-RPC handling', () => {
  const call = (message: object) => handleMessage(sources, JSON.stringify(message));

  it('answers initialize with the version asked for, or its latest', () => {
    for (const version of PROTOCOL_VERSIONS) {
      expect(call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: version } })).toMatchObject({
        id: 1,
        result: { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'on-hold-calls' } },
      });
    }
    expect(call({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2099-01-01' } })).toMatchObject({
      result: { protocolVersion: '2025-11-25' },
    });
  });

  it('lists the four tools, each marked read-only', () => {
    const reply = call({ jsonrpc: '2.0', id: 3, method: 'tools/list' }) as { result: { tools: { name: string; annotations: object }[] } };
    expect(reply.result.tools.map((tool) => tool.name)).toEqual(['list_calls', 'call_events', 'menu_tree', 'saved_route']);
    for (const tool of reply.result.tools) expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it('runs a tool, and reports bad arguments as a tool error', () => {
    expect(call({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'saved_route', arguments: { companyId: 'demo-helpline' } } })).toMatchObject({
      result: { isError: false, content: [{ type: 'text', text: expect.stringContaining('press 2, then 1.') as string }] },
    });
    for (const args of [{}, { companyId: 'Demo Helpline' }, { companyId: 'demo-helpline', extra: '1' }, { companyId: 7 }]) {
      expect(call({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'menu_tree', arguments: args } })).toMatchObject({
        result: { isError: true },
      });
    }
  });

  it('gives JSON-RPC errors for an unknown tool or method and bad JSON, and no reply to a notification', () => {
    expect(call({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'dial' } })).toMatchObject({ error: { code: -32602 } });
    expect(call({ jsonrpc: '2.0', id: 7, method: 'server/discover' })).toMatchObject({ error: { code: -32601 } });
    expect(handleMessage(sources, '{not json')).toMatchObject({ id: null, error: { code: -32700 } });
    expect(call({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(call({ jsonrpc: '2.0', id: 8, method: 'ping' })).toEqual({ jsonrpc: '2.0', id: 8, result: {} });
  });
});

describe('the stdio transport', () => {
  it('answers a whole session from the source file, one JSON line per request', async () => {
    const replies = await stdioSession(process.execPath, ['tools/mcp-on-hold-calls/src/server.ts'], SESSION);
    expect(replies).toEqual(SESSION.filter((m) => 'id' in m).map((m) => handleMessage(sources, JSON.stringify(m))));
  });
});
