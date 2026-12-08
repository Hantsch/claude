/**
 * Where the statistics' cache lives between two runs: `activity.json` in the app's data dir. It
 * holds what `core/activity` reduced the session logs to - times, counts and token numbers per
 * session, never a prompt or an answer - so a start reads only the logs that grew. The app's own
 * state: nothing of it is written to a project or to Claude Code. No runtime electron import.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeJsonAtomic } from './atomicJson.ts';

const FILE = 'activity.json';

/** The cache of the last run, or null when there is none that parses. */
export function loadActivityCache(userDataDir: string): unknown {
  try {
    return JSON.parse(readFileSync(join(userDataDir, FILE), 'utf8')) as unknown;
  } catch {
    return null;
  }
}

/** Throws when the file cannot be written; the caller treats that as "no cache next time". */
export function saveActivityCache(userDataDir: string, cache: unknown): void {
  writeJsonAtomic(join(userDataDir, FILE), cache, 0);
}
