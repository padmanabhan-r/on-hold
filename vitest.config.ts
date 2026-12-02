import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

// Extra settings for a workspace package's project, keyed by its folder
// relative to the repository root.
interface ProjectSettings {
  readonly setupFiles: readonly string[];
  readonly environment?: 'node' | 'jsdom';
}

const projectSettings: Readonly<Record<string, ProjectSettings>> = {
  'packages/menu-map': { setupFiles: ['test/support/fast-check-setup.ts'] },
  'apps/web': { setupFiles: ['test/support/setup.ts'], environment: 'jsdom' },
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
