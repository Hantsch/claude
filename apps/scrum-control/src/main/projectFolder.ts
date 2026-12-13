/**
 * A folder of a project as the disk really has it: named from the project root, inside it, with
 * links followed. The one check behind every folder the app writes into or reads cards from; no
 * runtime electron import.
 */

import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';
import { insideProject } from './cards.ts';

/** `path` lies strictly below `root` (both already real paths). */
export const within = (root: string, path: string): boolean => {
  const back = relative(root, path);
  return back !== '' && back !== '..' && !back.startsWith(`..${sep}`) && !isAbsolute(back);
};

export type ProjectFolder = { ok: true; folder: string } | { ok: false; reason: 'outside' | 'missing' };

/** The real path of `folder` (from the project root), or why it cannot be used: outside the project, or not there. */
export async function projectFolder(projectPath: string, folder: string): Promise<ProjectFolder> {
  const lexical = insideProject(projectPath, folder);
  if (lexical === null) return { ok: false, reason: 'outside' };
  try {
    const root = await realpath(projectPath);
    const real = await realpath(lexical);
    return within(root, real) ? { ok: true, folder: real } : { ok: false, reason: 'outside' };
  } catch {
    return { ok: false, reason: 'missing' };
  }
}
