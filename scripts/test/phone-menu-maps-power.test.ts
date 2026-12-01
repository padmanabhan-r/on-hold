// The phone-menu-maps power (powers/phone-menu-maps): its manifest, MCP
// configuration and skill follow the Agent Plugins 1.0.0 layout, and its
// bundled server, copied out of the repository, answers a whole MCP session
// exactly as the source does. A stale bundle fails here.
// https://agent-plugins.org/specification
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { handleMessage } from '../../tools/mcp-on-hold-calls/src/server.ts';
import { recordingsSource } from '../../tools/mcp-on-hold-calls/src/source.ts';
import { SESSION, stdioSession } from './support/mcp-session.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const powerDir = join(repoRoot, 'powers/phone-menu-maps');
const PLUGIN_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';
const MCP_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json';

const readJson = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(powerDir, file), 'utf8')) as Record<string, unknown>;

interface StdioServer {
  type: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
}

const mcp = readJson('mcp.json') as { $schema: string; mcpServers: Record<string, StdioServer> };
const server = mcp.mcpServers['on-hold-calls'];

describe('the phone-menu-maps power', () => {
  it('has a plugin.json with only the manifest fields Agent Plugins 1.0.0 allows', () => {
    const plugin = readJson('plugin.json');
    expect(plugin['$schema']).toBe(PLUGIN_SCHEMA);
    expect(plugin['name']).toBe('phone-menu-maps');
    expect(plugin['name']).toMatch(/^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/);
    const allowed = ['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions'];
    expect(Object.keys(plugin).filter((key) => !allowed.includes(key))).toEqual([]);
    expect(plugin['license']).toBe('Apache-2.0');
    expect(Array.isArray(plugin['keywords']) && plugin['keywords'].length > 0).toBe(true);
  });

  it('has an mcp.json for the same version, with one stdio server run from inside the power', () => {
    expect(Object.keys(mcp).sort()).toEqual(['$schema', 'mcpServers']);
    expect(mcp.$schema).toBe(MCP_SCHEMA);
    expect(Object.keys(mcp.mcpServers)).toEqual(['on-hold-calls']);
    if (server === undefined) throw new Error('no on-hold-calls server');
    expect(Object.keys(server).filter((key) => !['type', 'command', 'args', 'env', 'cwd'].includes(key))).toEqual([]);
    expect(server.type).toBe('stdio');
    expect(server.command).toMatch(/^[^\s/]+$/); // one bare executable token, no placeholder
    expect(server.env).toBeUndefined(); // no secrets, and nothing named PLUGIN_ROOT or PLUGIN_DATA
    for (const arg of server.args ?? []) {
      if (!arg.includes('${PLUGIN_ROOT}')) continue;
      const file = resolve(arg.replace('${PLUGIN_ROOT}', powerDir));
      expect(relative(powerDir, file).startsWith('..')).toBe(false);
      expect(existsSync(file)).toBe(true);
    }
  });

  it('has the reading-menu-maps skill, its name matching its folder', () => {
    const text = readFileSync(join(powerDir, 'skills/reading-menu-maps/SKILL.md'), 'utf8');
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '';
    expect(/^name: (.+)$/m.exec(front)?.[1]).toBe('reading-menu-maps');
    expect(/^description: (.+)$/m.exec(front)?.[1]?.length ?? 0).toBeGreaterThan(40);
    for (const topic of ['Nodes', 'branch status', 'trust', 'saved route']) expect(text.toLowerCase()).toContain(topic.toLowerCase());
  });
});

describe("the power's bundled server", () => {
  const copy = mkdtempSync(join(tmpdir(), 'phone-menu-maps-'));
  afterAll(() => rmSync(copy, { recursive: true, force: true }));

  it('answers a whole session as the source does, run from a copy of the power outside the repository', async () => {
    cpSync(powerDir, copy, { recursive: true });
    if (server === undefined) throw new Error('no on-hold-calls server');
    // The client expands ${PLUGIN_ROOT} in args and runs the server in the plugin root.
    const args = (server.args ?? []).map((arg) => arg.replaceAll('${PLUGIN_ROOT}', copy));
    const replies = await stdioSession(process.execPath, args, SESSION, copy);
    const sources = [recordingsSource()];
    const expected = SESSION.filter((m) => 'id' in m).map((m) => handleMessage(sources, JSON.stringify(m)));
    expect(replies, 'the bundle is stale: run node tools/mcp-on-hold-calls/bundle.ts').toEqual(expected);
  });
});
