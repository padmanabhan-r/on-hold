import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { kiroCountsPlugin } from './apps/web/vite/kiro-counts.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

// Extra settings for a workspace package's project, keyed by its folder
// relative to the repository root.
interface ProjectSettings {
  readonly setupFiles: readonly string[];
  readonly environment?: 'node' | 'jsdom';
  readonly plugins?: () => Plugin[];
}

const projectSettings: Readonly<Record<string, ProjectSettings>> = {
  'packages/menu-map': { setupFiles: ['test/support/fast-check-setup.ts'] },
  // The Kiro page imports the counts the build makes (virtual:kiro-counts).
  'apps/web': { setupFiles: ['test/support/setup.ts'], environment: 'jsdom', plugins: () => [kiroCountsPlugin()] },
};

// Vitest treats every folder a glob matches as a project, so list only the
// folders under apps/ and packages/ that hold a package.json.
export function workspacePackageDirs(): string[] {
  const dirs: string[] = [];
  for (const parent of ['apps', 'packages']) {
    const parentPath = join(repoRoot, parent);
    if (!existsSync(parentPath)) continue;
    for (const entry of readdirSync(parentPath, { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(join(parentPath, entry.name, 'package.json'))) {
        dirs.push(`${parent}/${entry.name}`);
      }
    }
  }
  return dirs.sort();
}

const packageProjects = workspacePackageDirs().map((dir) => {
  const root = join(repoRoot, dir);
  const settings = projectSettings[dir];
  const setupFiles = (settings?.setupFiles ?? []).map((file) => join(root, file));
  return {
    plugins: settings?.plugins?.() ?? [],
    test: {
      name: dir.slice(dir.indexOf('/') + 1),
      root,
      include: ['test/**/*.test.{ts,tsx}'],
      setupFiles,
      environment: settings?.environment ?? 'node',
    },
  };
});

export default defineConfig({
  test: {
    projects: [
      ...packageProjects,
      {
        test: {
          name: 'repo',
          root: repoRoot,
          include: ['scripts/test/**/*.test.ts'],
        },
      },
    ],
  },
});
