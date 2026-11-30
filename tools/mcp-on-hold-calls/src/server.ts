// on-hold-calls: a read-only MCP server over stdio (newline-delimited JSON-RPC
// 2.0). It speaks the initialize-handshake protocol, 2025-11-25 and the
// revisions before it, with no dependencies beyond Node, so the same file runs
// from the repository and, bundled, from the phone-menu-maps power.
// https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
// https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
// https://modelcontextprotocol.io/specification/2025-11-25/server/tools
import { realpathSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { recordingsSource, type CallSource } from './source.ts';
import { callEvents, listCalls, menuTree, savedRoute, type ToolResult } from './tools.ts';

export const SERVER_NAME = 'on-hold-calls';
export const SERVER_VERSION = '1.0.0';
export const PROTOCOL_VERSIONS: readonly string[] = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const COMPANY_ID = { type: 'string', pattern: '^[a-z][a-z0-9-]{0,159}$', description: 'A company id, for example demo-helpline.' };

interface ToolSpec {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly run: (sources: readonly CallSource[], args: Readonly<Record<string, unknown>>) => ToolResult;
}

const TOOLS: readonly ToolSpec[] = [
  {
    name: 'list_calls',
    title: 'List calls',
    description: 'The recorded On Hold calls: id, company, date, length and how many events each holds.',
    inputSchema: { type: 'object', properties: { companyId: COMPANY_ID }, additionalProperties: false },
    run: (sources, args) => listCalls(sources, args['companyId'] as string | undefined),
  },
  {
    name: 'call_events',
    title: 'Call events',
    description: "One call's events in order, each with its time from the start of the call.",
    inputSchema: {
      type: 'object',
      properties: { callId: { type: 'string', pattern: '^[a-z0-9-]{1,64}$', description: 'An id from list_calls.' } },
      required: ['callId'],
      additionalProperties: false,
    },
    run: (sources, args) => callEvents(sources, args['callId'] as string),
  },
  {
    name: 'menu_tree',
    title: 'Menu tree',
    description:
      "A company's phone menu tree, merged from its calls with @on-hold/menu-map, as an indented outline: " +
      'each action, the menu or outcome it led to, confidence, branch status and the options each menu offers.',
    inputSchema: { type: 'object', properties: { companyId: COMPANY_ID }, required: ['companyId'], additionalProperties: false },
    run: (sources, args) => menuTree(sources, args['companyId'] as string),
  },
  {
    name: 'saved_route',
    title: 'Saved route',
    description:
      'The saved route to a department for a company: the keys it presses, a one-line reason and its trust score. ' +
      'The goal defaults to the one its latest call aimed for.',
    inputSchema: {
      type: 'object',
      properties: {
        companyId: COMPANY_ID,
        goal: { type: 'string', minLength: 1, maxLength: 160, description: 'A department label, for example refunds.' },
      },
      required: ['companyId'],
      additionalProperties: false,
    },
    run: (sources, args) => savedRoute(sources, args['companyId'] as string, args['goal'] as string | undefined),
  },
];

// Checks arguments against the small subset of JSON Schema the tools use:
// string properties with a pattern or a length, required names, no others.
function checkArgs(spec: ToolSpec, args: unknown): string | null {
  if (args === undefined) args = {};
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return 'arguments must be an object';
  const schema = spec.inputSchema as {
    properties: Record<string, { pattern?: string; minLength?: number; maxLength?: number }>;
    required?: string[];
  };
  for (const name of schema.required ?? []) if (!(name in args)) return `missing argument ${name}`;
  for (const [name, value] of Object.entries(args)) {
    const property = schema.properties[name];
    if (property === undefined) return `unknown argument ${name}`;
    if (typeof value !== 'string') return `${name} must be a string`;
    if (property.pattern !== undefined && !new RegExp(property.pattern).test(value)) return `${name} is not in the expected form`;
    if (property.minLength !== undefined && value.length < property.minLength) return `${name} is too short`;
    if (property.maxLength !== undefined && value.length > property.maxLength) return `${name} is too long`;
  }
  return null;
}

type Id = string | number;
type Reply = { jsonrpc: '2.0'; id: Id | null; result: unknown } | { jsonrpc: '2.0'; id: Id | null; error: { code: number; message: string } };

const errorReply = (id: Id | null, code: number, message: string): Reply => ({ jsonrpc: '2.0', id, error: { code, message } });

// One JSON-RPC message in, at most one reply out (notifications get none).
export function handleMessage(sources: readonly CallSource[], line: string): Reply | null {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return errorReply(null, -32700, 'Parse error');
  }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) {
    return errorReply(null, -32600, 'Invalid request');
  }
  const { id, method, params } = message as { id?: unknown; method?: unknown; params?: unknown };
  const isRequest = typeof id === 'string' || typeof id === 'number';
  if (typeof method !== 'string') return isRequest ? errorReply(id, -32600, 'Invalid request') : null;
  if (!isRequest) return null; // notifications/initialized, notifications/cancelled and the like
  const p = (typeof params === 'object' && params !== null ? params : {}) as Record<string, unknown>;
  switch (method) {
    case 'initialize': {
      const asked = p['protocolVersion'];
      const version = typeof asked === 'string' && PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0];
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: version,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: SERVER_NAME, title: 'On Hold calls', version: SERVER_VERSION },
          instructions:
            'Read-only access to On Hold calls and the phone menu maps merged from them. ' +
            'Start with list_calls, then menu_tree or saved_route for a company. The demo company is fictional.',
        },
      };
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: TOOLS.map((tool) => ({
            name: tool.name,
            title: tool.title,
            description: tool.description,
            inputSchema: tool.inputSchema,
            annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
          })),
        },
      };
    case 'tools/call': {
      const spec = TOOLS.find((tool) => tool.name === p['name']);
      if (spec === undefined) return errorReply(id, -32602, `Unknown tool: ${String(p['name'])}`);
      const problem = checkArgs(spec, p['arguments']);
      if (problem !== null) {
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `Invalid arguments: ${problem}.` }], isError: true } };
      }
      const result = spec.run(sources, (p['arguments'] ?? {}) as Record<string, unknown>);
      return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: result.text }], isError: !result.ok } };
    }
    default:
      return errorReply(id, -32601, `Method not found: ${method}`);
  }
}

// Reads one message per line from `input` and writes one reply per line.
export function serve(sources: readonly CallSource[], input: NodeJS.ReadableStream, output: NodeJS.WritableStream): void {
  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on('line', (line) => {
    if (line.trim() === '') return;
    const reply = handleMessage(sources, line);
    if (reply !== null) output.write(`${JSON.stringify(reply)}\n`);
  });
}

// Run as a program, not when imported. Compared by path rather than with
// import.meta.main, so the bundled copy also runs on Node before 24.2.
const entry = process.argv[1];
if (entry !== undefined && realpathSync(entry) === fileURLToPath(import.meta.url)) {
  serve([recordingsSource()], process.stdin, process.stdout);
}
