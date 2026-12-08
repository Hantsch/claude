/**
 * Where the owner's projects live, guessed from the folders the active projects are in: the
 * parent folders of the given project paths, most projects first, and the folder above several
 * of those when it has more than one. Pure; offered while no root is configured.
 */

import { normalizePathKey } from '../adapters/claude/paths.ts';
import type { RootSuggestion } from './types.ts';

export const MAX_SUGGESTIONS = 5;

/** The parent folder of `path`, in the path's own spelling; null for a drive root or no parent. */
function parentOf(path: string): string | null {
  const trimmed = path.trim().replace(/[\\/]+$/, '');
  const cut = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
  if (cut <= 0) return null;
  const parent = trimmed.slice(0, cut).replace(/[\\/]+$/, '');
  // `C:` is a drive root, `\\wsl.localhost\Ubuntu` and `//server` are not a place to develop in.
  if (parent === '' || /^[a-zA-Z]:$/.test(parent) || /^[\\/]{2}[^\\/]*$/.test(parent)) return null;
  return parent;
}

interface Entry {
  path: string;
  count: number;
}

export function suggestRoots(paths: readonly string[]): RootSuggestion[] {
  const parents = new Map<string, Entry>();
  for (const path of paths) {
    const parent = parentOf(path);
    if (parent === null) continue;
    const key = normalizePathKey(parent);
    const entry = parents.get(key);
    if (entry === undefined) parents.set(key, { path: parent, count: 1 });
    else entry.count += 1;
  }

  const result = new Map<string, Entry>(parents);
  const byGrandparent = new Map<string, { path: string; members: Entry[] }>();
  for (const entry of parents.values()) {
    const grand = parentOf(entry.path);
    if (grand === null) continue;
    const key = normalizePathKey(grand);
    const group = byGrandparent.get(key) ?? { path: grand, members: [] };
    group.members.push(entry);
    byGrandparent.set(key, group);
  }
  for (const [key, group] of byGrandparent) {
    if (group.members.length < 2 || result.has(key)) continue;
    result.set(key, { path: group.path, count: group.members.reduce((sum, m) => sum + m.count, 0) });
  }

  return [...result.values()]
    .sort((a, b) => b.count - a.count || a.path.toLowerCase().localeCompare(b.path.toLowerCase()))
    .slice(0, MAX_SUGGESTIONS)
    .map((entry) => ({ path: entry.path, projectCount: entry.count }));
}
