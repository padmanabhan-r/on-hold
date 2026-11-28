import { readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import vitestConfig, { workspacePackageDirs } from '../../vitest.config.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

interface PackageJson {
  name?: string;
  packageManager?: string;
  engines?: { node?: string };
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

function readPackageJson(dir: string): PackageJson {
  return JSON.parse(readFileSync(join(repoRoot, dir, 'package.json'), 'utf8')) as PackageJson;
}

// Reads the `packages:` list of pnpm-workspace.yaml (plain block list only).
function workspaceGlobs(text: string): string[] {
  const globs: string[] = [];
  let inPackages = false;
  for (const line of text.split('\n')) {
    if (/^\S/.test(line)) {
      inPackages = line.trim() === 'packages:';
      continue;
    }
    const item = /^\s+-\s+(.+?)\s*$/.exec(line);
    if (inPackages && item?.[1] !== undefined) globs.push(item[1].replace(/^['"]|['"]$/g, ''));
  }
  return globs;
}

function projectRoots(): string[] {
  const projects = vitestConfig.test?.projects ?? [];
  return projects.map((project) => {
    if (typeof project !== 'object' || !('test' in project) || typeof project.test?.root !== 'string') {
      throw new Error('every Vitest project must be an inline config with a root');
    }
    return relative(repoRoot, project.test.root).split(sep).join('/');
  });
}

describe('workspace set-up', () => {
  it('lists only apps/* and packages/* in pnpm-workspace.yaml, with engineStrict', () => {
    const text = readFileSync(join(repoRoot, 'pnpm-workspace.yaml'), 'utf8');
    expect(workspaceGlobs(text)).toEqual(['apps/*', 'packages/*']);
    expect(text).toMatch(/^engineStrict: true$/m);
    expect(text).not.toMatch(/spikes/);
  });

  it('builds Vitest projects for the workspace packages and the repo only, none under spikes/', () => {
    const roots = projectRoots();
    expect(roots.filter((root) => root === 'spikes' || root.startsWith('spikes/'))).toEqual([]);
    expect(roots).toEqual([...workspacePackageDirs(), '']);
    expect(roots).toContain('packages/menu-map');
  });

  it('requires Node 24 and pins pnpm to an exact version', () => {
    const root = readPackageJson('.');
    expect(root.engines?.node).toBe('>=24.0.0 <25.0.0');
    expect(root.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
  });

  it('uses exact versions for every dependency in every workspace package.json', () => {
    // A dependency on another workspace package is linked with exactly `workspace:*`.
    const workspaceNames = new Set(workspacePackageDirs().map((dir) => readPackageJson(dir).name));
    const inexact: string[] = [];
    for (const dir of ['.', ...workspacePackageDirs()]) {
      const pkg = readPackageJson(dir);
      for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const) {
        for (const [name, version] of Object.entries(pkg[field] ?? {})) {
          const allowed = workspaceNames.has(name) ? version === 'workspace:*' : /^\d+\.\d+\.\d+$/.test(version);
          if (!allowed) inexact.push(`${dir}/package.json ${field} ${name}@${version}`);
        }
      }
    }
    expect(inexact).toEqual([]);
  });

  it('names the menu-map package @on-hold/menu-map', () => {
    expect(readPackageJson('packages/menu-map').name).toBe('@on-hold/menu-map');
  });

  it('includes @on-hold/protocol and @on-hold/web as workspace packages with Vitest projects', () => {
    expect(readPackageJson('packages/protocol').name).toBe('@on-hold/protocol');
    expect(readPackageJson('apps/web').name).toBe('@on-hold/web');
    expect(workspacePackageDirs()).toEqual(expect.arrayContaining(['apps/web', 'packages/protocol']));
    expect(projectRoots()).toEqual(expect.arrayContaining(['apps/web', 'packages/protocol']));
  });

  it('gives both packages a typecheck script, which the root typecheck runs, and the web app a build', () => {
    expect(readPackageJson('.').scripts?.typecheck).toContain('pnpm -r run typecheck');
    for (const dir of ['packages/protocol', 'apps/web']) {
      expect(readPackageJson(dir).scripts?.typecheck, dir).toMatch(/\btsc -p /);
    }
    expect(readPackageJson('apps/web').scripts?.build).toBe('tsc -p tsconfig.json && vite build');
  });
});
