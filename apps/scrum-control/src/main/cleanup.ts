/**
 * The cleanup (CONCEPT §14): on the owner's request, the history of a project's ai-scrum files
 * is moved to the bin - finished stories' files, what finished sprints left beside their
 * `sprint.md`, closed cards, prototypes of finished stories. Besides a card's answer
 * (`cards.ts`) it is the only thing the app changes in a project, and it is narrower than a
 * delete in three ways:
 *
 *  - what goes is decided by the parser from a read made for this call (`CleanupRead`), never
 *    by the renderer, which only names kinds and an age;
 *  - every path is resolved inside the project root and refused when it would leave it;
 *  - nothing is unlinked: `shell.trashItem` moves it to the Recycle Bin / the Trash, and where
 *    there is no bin the cleanup is refused.
 *
 * The app commits nothing: the removal shows up as deleted files in the project's git state,
 * for the owner to commit. `test/unit/boundaries.test.ts` pins this file.
 */

import { shell } from 'electron';
import type { CleanupRead } from '../core/repository/service.ts';
import { CLEANUP_AGES, cleanupItems, selectCleanup } from '../core/repository/story.ts';
import type { CleanupPlan, CleanupRequest, CleanupResult, StorageKind } from '../core/repository/types.ts';
import { insideProject } from './cards.ts';

const KINDS: readonly StorageKind[] = ['stories', 'sprints', 'cards', 'prototypes'];

/** Where removed files go, in the platform's own word. */
export const binName = (platform: NodeJS.Platform = process.platform): string =>
  platform === 'win32' ? 'Recycle Bin' : 'Trash';

/** A network share or a WSL folder has no bin: there a removal would be final, so there is none. */
export function binBlocker(projectPath: string, platform: NodeJS.Platform = process.platform): string | null {
  return /^(\\\\|\/\/)/.test(projectPath)
    ? `This project is on a network or WSL path, where there is no ${binName(platform)}. Clean it up by hand there.`
    : null;
}

/** What the renderer sent, checked: known kinds and one of the offered ages, or null. */
export function toCleanupRequest(raw: unknown): CleanupRequest | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  const kinds = Array.isArray(value['kinds']) ? KINDS.filter((kind) => (value['kinds'] as unknown[]).includes(kind)) : [];
  const days = value['olderThanDays'];
  if (kinds.length === 0 || typeof days !== 'number' || !CLEANUP_AGES.includes(days)) return null;
  return { kinds, olderThanDays: days };
}

export interface CleanupContext {
  projectPath: string;
  /** A session of the project is working right now. */
  isWorking: boolean;
  now: number;
}

function blockerOf(read: CleanupRead, context: CleanupContext): string | null {
  return (
    binBlocker(context.projectPath) ??
    read.blocked ??
    (context.isWorking ? 'A session is working in this project. Clean up when it is idle.' : null)
  );
}

/** What could go, for the dialog: no paths, they stay in main. */
export function cleanupPlan(read: CleanupRead, context: CleanupContext): CleanupPlan {
  return { items: cleanupItems(read.history), blocked: blockerOf(read, context), bin: binName() };
}

/** Moves the selected history to the bin, item by item; an item that fails is named and the rest goes on. */
export async function removeHistory(
  read: CleanupRead,
  request: CleanupRequest,
  context: CleanupContext,
  toBin: (file: string) => Promise<void> = (file) => shell.trashItem(file),
): Promise<CleanupResult> {
  const blocked = blockerOf(read, context);
  if (blocked !== null) return { ok: false, message: blocked, removed: 0, bytes: 0 };
  const chosen = selectCleanup(read.history, request, context.now);
  if (chosen.length === 0) return { ok: true, message: 'Nothing to clean up.', removed: 0, bytes: 0 };

  let removed = 0;
  let bytes = 0;
  const failed: string[] = [];
  for (const item of chosen) {
    const files = item.paths.map((path) => insideProject(context.projectPath, path));
    if (files.some((file) => file === null)) {
      failed.push(item.id);
      continue;
    }
    try {
      for (const file of files) await toBin(file as string);
      removed += 1;
      bytes += item.bytes;
    } catch {
      failed.push(item.id);
    }
  }
  const bin = binName();
  const moved = `${removed} ${removed === 1 ? 'item' : 'items'} moved to the ${bin}`;
  if (failed.length === 0) {
    return { ok: true, message: `${moved}. Commit the deletion in the project to keep it.`, removed, bytes };
  }
  const shown = failed.slice(0, 5).join(', ') + (failed.length > 5 ? ` and ${failed.length - 5} more` : '');
  return { ok: removed > 0, message: `${moved}; ${failed.length} could not be moved (${shown}).`, removed, bytes };
}
