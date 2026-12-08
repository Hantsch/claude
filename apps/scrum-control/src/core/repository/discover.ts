/**
 * Finds the projects under the configured development folders (the `repositories.roots`
 * setting) by looking at the folders themselves. Pure over an injected lister, so a test hands it
 * a fake tree; read-only.
 *
 *  - A root's child directories are looked at, except hidden ones (`.x`) and a few system
 *    folders. A directory is a project when it holds `.git` (directory or file),
 *    `.claude/ai-scrum.md` or `.claude/ai-scrum.lock`.
 *  - A child that is not a project is a group: its own child directories that are projects are
 *    listed with `group` set. Nothing deeper is looked at.
 *  - A root that is itself a project is listed alone.
 *  - One listing per candidate folder, plus `.claude` and `docs` only when the folder's own
 *    listing shows them.
 */

import { stat } from 'node:fs/promises';
import { normalizePathKey } from '../adapters/claude/paths.ts';
import type { Reader } from '../scrum/parser.ts';

/** The most projects one discovery returns. */
export const MAX_PROJECTS = 300;
/** Folders listed at the same time. */
const LIST_CONCURRENCY = 8;

const SKIPPED = new Set(['node_modules', '$recycle.bin', 'system volume information']);

export interface FoundProject {
  /** `normalizePathKey(path)`. */
  key: string;
  path: string;
  /** Folder name. */
  name: string;
  /** The root it was found under, as configured (trailing separators removed). */
  root: string;
  /** The folder between root and project; '' when directly under the root. */
  group: string;
  hasGit: boolean;
  /** Worth a `scan()`: ai-scrum profile or lock, a roadmap or a sprints folder. */
  hasScrumMarker: boolean;
}

export interface Discovery {
  projects: FoundProject[];
  errors: { root: string; message: string }[];
}

export type DirExists = (path: string) => Promise<boolean>;

/** Read-only existence check: is `path` a directory? */
export const directoryExists: DirExists = async (path) => {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
};

type Entries = Awaited<ReturnType<Reader['list']>>;

interface Probe {
  hasGit: boolean;
  isProject: boolean;
  hasScrumMarker: boolean;
}

function separatorOf(root: string): string {
  return root.includes('\\') ? '\\' : '/';
}

function joinPath(base: string, name: string, sep: string): string {
  return base.endsWith('/') || base.endsWith('\\') ? `${base}${name}` : `${base}${sep}${name}`;
}

function isSkipped(name: string): boolean {
  return name.startsWith('.') || SKIPPED.has(name.toLowerCase());
}

/** Runs `fn` over `items`, at most `limit` at a time; the results keep the input order. */
async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      out[index] = await fn(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Reads what a folder's listing says; lists `.claude` and `docs` only when they are there. */
async function probe(list: Reader['list'], path: string, entries: Entries): Promise<Probe> {
  const sep = separatorOf(path);
  const has = (name: string, dir: boolean | null): boolean =>
    entries.some((e) => e.name === name && (dir === null || e.isDir === dir));
  const hasGit = has('.git', null);
  let hasAiScrum = false;
  let hasScrumMarker = false;
  if (has('.claude', true)) {
    const claude = await list(joinPath(path, '.claude', sep)).catch(() => []);
    hasAiScrum = claude.some((e) => !e.isDir && (e.name === 'ai-scrum.md' || e.name === 'ai-scrum.lock'));
  }
  hasScrumMarker = hasAiScrum;
  if (!hasScrumMarker && has('docs', true)) {
    const docs = await list(joinPath(path, 'docs', sep)).catch(() => []);
    hasScrumMarker = docs.some((e) => (e.name === 'ROADMAP.md' && !e.isDir) || (e.name === 'sprints' && e.isDir));
  }
  return { hasGit, isProject: hasGit || hasAiScrum, hasScrumMarker };
}

/** The child directory names worth looking at. */
function childDirs(entries: Entries): string[] {
  return entries.filter((e) => e.isDir && !isSkipped(e.name)).map((e) => e.name);
}

async function listOrNull(list: Reader['list'], path: string): Promise<Entries | null> {
  try {
    return await list(path);
  } catch {
    return null;
  }
}

/** What a folder is, from its own listing. */
export interface FolderInspection extends Probe {
  entries: Entries;
}

/** Null when the folder cannot be listed. */
export async function inspectFolder(list: Reader['list'], path: string): Promise<FolderInspection | null> {
  const entries = await listOrNull(list, path);
  if (entries === null) return null;
  return { ...(await probe(list, path, entries)), entries };
}

function found(path: string, name: string, root: string, group: string, p: Probe): FoundProject {
  return {
    key: normalizePathKey(path),
    path,
    name,
    root,
    group,
    hasGit: p.hasGit,
    hasScrumMarker: p.hasScrumMarker,
  };
}

export async function discoverProjects(
  list: Reader['list'],
  roots: readonly string[],
  exists: DirExists = directoryExists,
): Promise<Discovery> {
  const errors: Discovery['errors'] = [];
  const all: FoundProject[] = [];

  for (const configured of roots) {
    const root = configured.replace(/[\\/]+$/, '') || configured;
    const sep = separatorOf(root);
    const rootDir = /^[a-zA-Z]:$/.test(root) ? `${root}${sep}` : root;
    let entries: Entries;
    try {
      if (!(await exists(rootDir))) {
        errors.push({ root: configured, message: 'Folder not found' });
        continue;
      }
      entries = await list(rootDir);
    } catch (error) {
      errors.push({ root: configured, message: error instanceof Error ? error.message : String(error) });
      continue;
    }

    const own = await probe(list, rootDir, entries);
    if (own.isProject) {
      const name = root.split(/[\\/]/).filter(Boolean).pop() ?? root;
      all.push(found(root, name, root, '', own));
      continue;
    }

    const children = await mapLimit(childDirs(entries), LIST_CONCURRENCY, async (name) => {
      const path = joinPath(root, name, sep);
      return { name, path, result: await inspectFolder(list, path) };
    });
    const groups: { name: string; path: string; entries: Entries }[] = [];
    for (const child of children) {
      if (child.result === null) continue;
      if (child.result.isProject) {
        all.push(found(child.path, child.name, root, '', child.result));
      } else {
        groups.push({ name: child.name, path: child.path, entries: child.result.entries });
      }
    }

    const grandChildren = groups.flatMap((group) =>
      childDirs(group.entries).map((name) => ({ group: group.name, name, path: joinPath(group.path, name, sep) })),
    );
    const grandFound = await mapLimit(grandChildren, LIST_CONCURRENCY, async (child) => ({
      child,
      result: await inspectFolder(list, child.path),
    }));
    for (const { child, result } of grandFound) {
      if (result !== null && result.isProject) {
        all.push(found(child.path, child.name, root, child.group, result));
      }
    }
  }

  const seen = new Set<string>();
  const unique = all.filter((project) => (seen.has(project.key) ? false : (seen.add(project.key), true)));
  const lower = (s: string): string => s.toLowerCase();
  unique.sort(
    (a, b) =>
      lower(a.group).localeCompare(lower(b.group)) ||
      lower(a.name).localeCompare(lower(b.name)) ||
      a.key.localeCompare(b.key),
  );
  return { projects: unique.slice(0, MAX_PROJECTS), errors };
}
