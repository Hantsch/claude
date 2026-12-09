/**
 * The scanner's file access on Node's `fs/promises` (CONCEPT §4). Read-only: a missing file is
 * `null`, a missing directory is `[]`, anything else (permissions, a busy file) throws so the
 * monitor can report it instead of showing a project as empty.
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Reader, TreeFile, TreeReader } from './parser.ts';

/** Directory listings above this many files skip the per-file `stat` (requirements folders). */
const STAT_LIMIT = 64;

const MISSING = new Set(['ENOENT', 'ENOTDIR']);

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && MISSING.has((error as { code?: string }).code ?? '');
}

/** A folder tree is not followed deeper than this, nor past this many files: a footprint is a figure, not an audit. */
const TREE_MAX_DEPTH = 8;
const TREE_MAX_FILES = 20_000;
/** Never part of ai-scrum's files, wherever a profile points its folders. */
const TREE_SKIPPED = new Set(['.git', 'node_modules']);

/**
 * Every file under `path` with its size and write time, paths from `path` with `/`. Read-only;
 * a missing folder is empty, links are not followed, and a file that vanishes mid-walk is left out.
 */
export async function listTree(path: string): Promise<TreeFile[]> {
  const out: TreeFile[] = [];
  const walk = async (dir: string, prefix: string, depth: number): Promise<void> => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (isMissing(error)) return;
      throw error;
    }
    for (const entry of entries) {
      if (out.length >= TREE_MAX_FILES) return;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < TREE_MAX_DEPTH && !TREE_SKIPPED.has(entry.name)) await walk(full, `${prefix}${entry.name}/`, depth + 1);
      } else if (entry.isFile()) {
        try {
          const info = await stat(full);
          out.push({ path: `${prefix}${entry.name}`, bytes: info.size, mtimeMs: info.mtimeMs });
        } catch {
          // Gone between the listing and the stat.
        }
      }
    }
  };
  await walk(path, '', 0);
  return out;
}

/** The reader plus `tree`, for the footprint of a project's ai-scrum files (CONCEPT §14). */
export function createTreeReader(configDir: string | null): TreeReader {
  return { ...createFsReader(configDir), tree: listTree };
}

export function createFsReader(configDir: string | null): Reader {
  return {
    configDir,
    async read(path) {
      try {
        return await readFile(path, 'utf8');
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    async list(path) {
      let entries;
      try {
        entries = await readdir(path, { withFileTypes: true });
      } catch (error) {
        if (isMissing(error)) return [];
        throw error;
      }
      // The trail's heartbeat is the mtime of a file in a small sprint folder; a requirements
      // folder with hundreds of stories has no use for one.
      const wantTimes = entries.length <= STAT_LIMIT;
      return Promise.all(
        entries.map(async (entry) => {
          const isDir = entry.isDirectory();
          if (isDir || !wantTimes) return { name: entry.name, isDir };
          try {
            return { name: entry.name, isDir, mtimeMs: (await stat(join(path, entry.name))).mtimeMs };
          } catch {
            return { name: entry.name, isDir };
          }
        }),
      );
    },
  };
}
