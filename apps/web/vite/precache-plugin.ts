// Writes precache.json into the build: the list of files the service worker
// caches on install (Req 10.3), and a version that changes whenever any of
// them changes. The dev server has no precache.json, so there the worker
// passes every request through to the network.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';

export const PRECACHE_FILE = 'precache.json';

// Public files the worker must not cache: itself, notes for developers, the
// host's _headers and _redirects rules, and the files crawlers fetch.
const NOT_PRECACHED = new Set(['sw.js', '_headers', '_redirects']);
export function isPrecachedPublicFile(path: string): boolean {
  return !NOT_PRECACHED.has(path) && !path.endsWith('.md') && !path.startsWith('.well-known/');
}

function listFiles(dir: string, root = dir): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(path, root));
    else if (entry.isFile()) files.push(relative(root, path).split(sep).join('/'));
  }
  return files;
}

export interface PrecacheManifest {
  readonly version: string;
  readonly files: readonly string[];
}

// Builds the manifest from the output file names and contents. index.html is
// cached as `/`, which is what a navigation falls back to offline.
export function precacheManifest(contents: ReadonlyMap<string, string | Uint8Array>): PrecacheManifest {
  const names = [...contents.keys()].filter((name) => !name.endsWith('.map')).sort();
  const hash = createHash('sha256');
  for (const name of names) {
    hash.update(name);
    hash.update('\0');
    hash.update(contents.get(name) ?? '');
    hash.update('\0');
  }
  const files = ['/', ...names.filter((name) => name !== 'index.html').map((name) => `/${name}`)];
  return { version: hash.digest('hex').slice(0, 16), files };
}

export function precachePlugin(): Plugin {
  let publicDir = '';
  return {
    name: 'on-hold-precache',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      const contents = new Map<string, string | Uint8Array>();
      for (const [name, output] of Object.entries(bundle)) {
        contents.set(name, output.type === 'chunk' ? output.code : output.source);
      }
      if (publicDir !== '') {
        for (const name of listFiles(publicDir).filter(isPrecachedPublicFile)) {
          contents.set(name, readFileSync(join(publicDir, name)));
        }
      }
      this.emitFile({
        type: 'asset',
        fileName: PRECACHE_FILE,
        source: `${JSON.stringify(precacheManifest(contents), null, 2)}\n`,
      });
    },
  };
}
