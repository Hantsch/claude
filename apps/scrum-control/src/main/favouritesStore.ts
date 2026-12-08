/**
 * The projects the owner starred in the Projects view. That is the app's own state and stays in
 * its data dir (`favourites.json`); nothing of it is written to a project. No runtime electron
 * import: unit-testable in plain Node.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeJsonAtomic } from './atomicJson.ts';

const FILE = 'favourites.json';

function load(userDataDir: string): string[] {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(userDataDir, FILE), 'utf8'));
    const keys = typeof parsed === 'object' && parsed !== null ? (parsed as { projects?: unknown }).projects : undefined;
    if (!Array.isArray(keys)) return [];
    return [...new Set(keys.filter((key): key is string => typeof key === 'string' && key !== ''))];
  } catch {
    return [];
  }
}

export class FavouritesStore {
  private readonly userDataDir: string;
  private keys: string[];

  constructor(userDataDir: string) {
    this.userDataDir = userDataDir;
    this.keys = load(userDataDir);
  }

  /** The keys of the starred projects, in the order they were starred. */
  get(): string[] {
    return [...this.keys];
  }

  /** Stars a project, or takes the star off. Returns what `get` now answers. */
  set(projectKey: string, isFavourite: boolean): string[] {
    const without = this.keys.filter((key) => key !== projectKey);
    this.keys = isFavourite ? [...without, projectKey] : without;
    try {
      writeJsonAtomic(join(this.userDataDir, FILE), { projects: this.keys });
    } catch {
      // A star that does not survive a restart is a convenience lost, not an error to raise.
    }
    return this.get();
  }
}
