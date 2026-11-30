// A whole MCP stdio session with a server run as a child process, shared by
// the on-hold-calls tests and the phone-menu-maps power's bundle test.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

// Sends each message on its own line to a fresh server process and returns the replies.
export async function stdioSession(
  command: string,
  args: readonly string[],
  messages: readonly object[],
  cwd: string = repoRoot,
): Promise<unknown[]> {
  const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString('utf8')));
  for (const message of messages) child.stdin.write(`${JSON.stringify(message)}\n`);
  child.stdin.end();
  await new Promise((resolve) => child.on('close', resolve));
  return out
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as unknown);
}

export const SESSION: readonly object[] = [
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '0' } } },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_calls', arguments: {} } },
  { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'call_events', arguments: { callId: 'first-recording-joined' } } },
  { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'menu_tree', arguments: { companyId: 'demo-helpline' } } },
  { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'saved_route', arguments: { companyId: 'demo-helpline' } } },
];
