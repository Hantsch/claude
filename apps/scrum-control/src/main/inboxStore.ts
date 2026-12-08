/**
 * "Later" in the inbox (CONCEPT §11): a card the user snoozed is hidden until the next day.
 * That is the app's own state and stays in its data dir (`inbox.json`); nothing of it is written
 * to the project. No runtime electron import: unit-testable in plain Node.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { InboxLater } from '../shared/ipc.ts';
import { writeJsonAtomic } from './atomicJson.ts';

const FILE = 'inbox.json';

/** The key a snoozed card is stored under: ids run per project. */
export const inboxKey = (projectKey: string, cardId: string): string => `${projectKey}#${cardId}`;

/** "Until tomorrow": the next local midnight after `now`. */
export function laterUntil(now: number): number {
  const day = new Date(now);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
}

function load(userDataDir: string): InboxLater {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(userDataDir, FILE), 'utf8'));
    const later = typeof parsed === 'object' && parsed !== null ? (parsed as { later?: unknown }).later : undefined;
    if (typeof later !== 'object' || later === null) return {};
    return Object.fromEntries(
      Object.entries(later).filter((entry): entry is [string, number] => Number.isFinite(entry[1])),
    );
  } catch {
    return {};
  }
}

export class InboxStore {
  private readonly userDataDir: string;
  private later: InboxLater;

  constructor(userDataDir: string) {
    this.userDataDir = userDataDir;
    this.later = load(userDataDir);
  }

  /** The snoozed cards that are still snoozed at `now`: key to the time the snooze ends. */
  get(now: number): InboxLater {
    return Object.fromEntries(Object.entries(this.later).filter(([, until]) => until > now));
  }

  /** Snoozes a card until tomorrow, or wakes it. Returns what `get` now answers. */
  set(key: string, isLater: boolean, now: number): InboxLater {
    const next = this.get(now);
    if (isLater) next[key] = laterUntil(now);
    else delete next[key];
    this.later = next;
    try {
      writeJsonAtomic(join(this.userDataDir, FILE), { later: next });
    } catch {
      // A snooze that does not survive a restart is a convenience lost, not an error to raise.
    }
    return next;
  }
}
