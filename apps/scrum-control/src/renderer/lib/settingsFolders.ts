/**
 * The small pure rules behind the Project folders section: when two spellings name the same
 * folder, how many projects sit under a root, and what adding a folder does to the list.
 */

import type { RepoProject, RepoState, RootSuggestion } from '../../core/repository/types.ts';

/** A folder path as a comparable key: slash style, trailing separators and case do not matter. */
export function folderKey(path: string): string {
  return path.trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/** The projects found under `root`. */
export function projectsUnder(root: string, projects: readonly RepoProject[]): number {
  const key = folderKey(root);
  return projects.filter((project) => folderKey(project.root) === key).length;
}

/** The roots with `path` appended; null when it is empty or already listed. */
export function withRoot(roots: readonly string[], path: string): string[] | null {
  const trimmed = path.trim();
  if (trimmed === '') return null;
  const key = folderKey(trimmed);
  if (roots.some((root) => folderKey(root) === key)) return null;
  return [...roots, trimmed];
}

export interface RootStatus {
  tone: 'dim' | 'warn';
  text: string;
}

/** What a root's row says under its path: a count, "scanning...", or the scan's error. */
export function rootStatus(root: string, repo: RepoState): RootStatus {
  const key = folderKey(root);
  const error = repo.errors.find((entry) => folderKey(entry.root) === key);
  if (error) return { tone: 'warn', text: error.message };
  const known = repo.roots.some((entry) => folderKey(entry) === key);
  const count = projectsUnder(root, repo.projects);
  if (count === 0 && (repo.scanning || !known)) return { tone: 'dim', text: 'scanning...' };
  if (count === 0) return { tone: 'dim', text: 'No projects found' };
  return { tone: 'dim', text: `${count} project${count === 1 ? '' : 's'} found` };
}

/** The button text of a suggested folder: "<path> - 6 open projects". */
export function suggestionLabel(suggestion: RootSuggestion): string {
  const n = suggestion.projectCount;
  return `${suggestion.path} - ${n} open project${n === 1 ? '' : 's'}`;
}
