// The Menu_Store (call-engine Req 9.1, design.md "Menu_Store"): one Menu_Tree
// per key, held in memory and written as menu-map's serializeTree JSON, one
// file per key, under the git-ignored apps/server/data/ folder. Every file is
// read back with loadTree at startup, so trees survive a restart. The
// deployed server keeps them in DynamoDB instead (dynamo-menus.ts).
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { emptyTree, loadTree, merge, serializeTree, type CallPath, type MenuTree, type PathError, type Result } from '@on-hold/menu-map';
import { SERVER_ROOT } from '../config.ts';
import type { MenuStore } from './ports.ts';

export const DATA_DIR = join(SERVER_ROOT, 'data');
const SUFFIX = '.tree.json';

const fileOf = (key: string): string => `${encodeURIComponent(key)}${SUFFIX}`;

// One Call_Path merged into a key's tree, or into an empty tree for the
// path's company when the key has none yet. Shared by every Menu_Store.
export function mergeInto(base: MenuTree | undefined, path: CallPath): Result<MenuTree, PathError> {
  let tree = base;
  if (tree === undefined) {
    const empty = emptyTree(path.companyId);
    if (!empty.ok) return { ok: false, error: { ...empty.error, stepIndex: null } };
    tree = empty.value;
  }
  const merged = merge(tree, path);
  if (!merged.ok) return merged;
  return { ok: true, value: merged.value.tree };
}

export class FileMenuStore implements MenuStore {
  private readonly trees = new Map<string, MenuTree>();
  private readonly dir: string;
  readonly unreadable: string[] = []; // files loadTree refused, by name

  constructor(dir = DATA_DIR) {
    this.dir = dir;
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(SUFFIX)) continue;
      const loaded = loadTree(readFileSync(join(dir, name), 'utf8'));
      if (loaded.ok) this.trees.set(decodeURIComponent(name.slice(0, -SUFFIX.length)), loaded.value);
      else this.unreadable.push(name);
    }
  }

  get(key: string): MenuTree | null {
    return this.trees.get(key) ?? null;
  }

  set(key: string, tree: MenuTree): void {
    this.trees.set(key, tree);
    this.write(key, tree);
  }

  merge(key: string, path: CallPath): Result<MenuTree, PathError> {
    const merged = mergeInto(this.trees.get(key), path);
    if (merged.ok) this.set(key, merged.value);
    return merged;
  }

  private write(key: string, tree: MenuTree): void {
    mkdirSync(this.dir, { recursive: true });
    const path = join(this.dir, fileOf(key));
    writeFileSync(`${path}.part`, serializeTree(tree));
    renameSync(`${path}.part`, path);
  }
}
