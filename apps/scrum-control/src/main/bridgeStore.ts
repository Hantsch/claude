/**
 * What the owner decided about the bridge to the court (CONCEPT §15): the address, the switch, the
 * key, which projects are ticked and which are sensitive, and how the last report went. It is the
 * app's own state in its data dir (`bridge.json`) and is never written to a project.
 *
 * The key is kept only encrypted, by the operating system's protected storage (Electron's
 * `safeStorage`, behind the `KeyProtection` seam so this file stays unit-testable in plain Node).
 * Without such storage a key is refused rather than kept in the clear. The key never leaves this
 * class except through `key()`, which only the bridge module calls, and it is in no log or view.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCourtAddress } from '../core/bridge/address.ts';
import type { BridgeChange, BridgeIdeaProblem, BridgeIdeasView, BridgeMark, BridgeProjectRow, BridgeView } from '../shared/ipc.ts';
import { writeJsonAtomic } from './atomicJson.ts';

const FILE = 'bridge.json';
/** A key is a short line of text; anything else is a paste gone wrong. */
const MAX_KEY_CHARS = 200;

/** The operating system's protected storage: text in, opaque base64 out, and back. */
export interface KeyProtection {
  available(): boolean;
  encrypt(text: string): string;
  /** Null when the value cannot be decrypted (another user, another machine). */
  decrypt(sealed: string): string | null;
}

interface Stored {
  /** The parsed origin; '' for none. */
  address: string;
  enabled: boolean;
  /** The key, sealed by `KeyProtection`; null for none. */
  sealedKey: string | null;
  /** Per project key (`normalizePathKey`): ticked and sensitive. A project not listed is neither. */
  projects: Record<string, { ticked: boolean; sensitive: boolean }>;
  /** A report with projects in it reached the court, so an empty one still has to be told. */
  reported: boolean;
  lastOkAt: number | null;
  lastError: string | null;
}

const EMPTY: Stored = { address: '', enabled: false, sealedKey: null, projects: {}, reported: false, lastOkAt: null, lastError: null };

function load(file: string): Stored {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<Stored> | null;
    if (typeof raw !== 'object' || raw === null) return { ...EMPTY };
    const projects: Stored['projects'] = {};
    for (const [key, mark] of Object.entries(raw.projects ?? {})) {
      if (typeof mark === 'object' && mark !== null) projects[key] = { ticked: mark.ticked === true, sensitive: mark.sensitive === true };
    }
    return {
      address: typeof raw.address === 'string' ? (parseCourtAddress(raw.address) ?? '') : '',
      enabled: raw.enabled === true,
      sealedKey: typeof raw.sealedKey === 'string' && raw.sealedKey !== '' ? raw.sealedKey : null,
      projects,
      reported: raw.reported === true,
      lastOkAt: typeof raw.lastOkAt === 'number' ? raw.lastOkAt : null,
      lastError: typeof raw.lastError === 'string' ? raw.lastError : null,
    };
  } catch {
    return { ...EMPTY };
  }
}

export class BridgeStore {
  private readonly file: string;
  private state: Stored;
  private changes = 0;
  /** Not persisted: what the last fetches did says nothing after a restart. */
  private ideas: BridgeIdeasView = { lastAt: null, arrived: 0, error: null, problems: [] };
  private readonly listeners = new Set<(kind: 'config' | 'status') => void>();

  constructor(
    userDataDir: string,
    private readonly protection: KeyProtection,
  ) {
    this.file = join(userDataDir, FILE);
    this.state = load(this.file);
  }

  /** The projects the owner may tick, from the repository: named by key, never by path. */
  view(rows: readonly { key: string; name: string }[]): BridgeView {
    const projects: BridgeProjectRow[] = rows.map((row) => ({
      key: row.key,
      name: row.name,
      ticked: this.state.projects[row.key]?.ticked === true,
      sensitive: this.state.projects[row.key]?.sensitive === true,
    }));
    return {
      address: this.state.address,
      enabled: this.state.enabled,
      hasKey: this.state.sealedKey !== null,
      canKeepKey: this.protection.available(),
      lastOkAt: this.state.lastOkAt,
      lastError: this.state.lastError,
      projects,
      ideas: { ...this.ideas, problems: this.ideas.problems.map((problem) => ({ ...problem })) },
    };
  }

  /** What the bridge module needs to send: only complete when it is switched on, has an address and a key. */
  connection(): { origin: string; key: string } | null {
    const { address, enabled, sealedKey } = this.state;
    if (!enabled || address === '' || sealedKey === null) return null;
    const key = this.protection.decrypt(sealedKey);
    return key === null || key === '' ? null : { origin: address, key };
  }

  /** Counts the owner's changes, so a request that was in flight across one can be told from the rest. */
  generation(): number {
    return this.changes;
  }

  marks(): Readonly<Stored['projects']> {
    return this.state.projects;
  }

  wasReported(): boolean {
    return this.state.reported;
  }

  /** Applies what the owner changed; the first invalid part refuses the whole change. */
  change(change: BridgeChange): { ok: true } | { ok: false; message: string } {
    const next: Stored = { ...this.state };
    if (change.address !== undefined) {
      if (change.address.trim() === '') next.address = '';
      else {
        const origin = parseCourtAddress(change.address);
        if (origin === null) return { ok: false, message: 'The address must be the kingdom\'s web address, like https://kingdom.example:8420, without a path.' };
        if (origin !== this.state.address) {
          // A key belongs to the address it was made for: it never follows the owner to another one.
          next.sealedKey = null;
          next.enabled = false;
          next.reported = false;
          next.lastOkAt = null;
          next.lastError = null;
        }
        next.address = origin;
      }
    }
    if (change.key !== undefined) {
      if (change.key === null || change.key.trim() === '') next.sealedKey = null;
      else {
        const key = change.key.trim();
        if (key.length > MAX_KEY_CHARS || !/^[\x21-\x7e]+$/.test(key)) return { ok: false, message: 'That does not look like a bridge key.' };
        if (!this.protection.available()) return { ok: false, message: 'This computer has no protected storage for the key, so it is not kept.' };
        next.sealedKey = this.protection.encrypt(key);
      }
      // A new key is a new start: the old failure says nothing about it.
      next.lastError = null;
    }
    if (change.enabled !== undefined) next.enabled = change.enabled === true;
    this.commit(next);
    return { ok: true };
  }

  mark(key: string, mark: BridgeMark): void {
    const before = this.state.projects[key] ?? { ticked: false, sensitive: false };
    const after = { ticked: mark.ticked ?? before.ticked, sensitive: mark.sensitive ?? before.sensitive };
    const projects = { ...this.state.projects };
    // Neither ticked nor sensitive is the default: no row.
    if (!after.ticked && !after.sensitive) delete projects[key];
    else projects[key] = after;
    this.commit({ ...this.state, projects });
  }

  /** The outcome of a report. It changes the status shown in Settings and nothing else. */
  noteResult(result: { ok: true; at: number; reported: boolean } | { ok: false; error: string }): void {
    this.commit(
      result.ok
        ? { ...this.state, lastOkAt: result.at, lastError: null, reported: result.reported }
        : { ...this.state, lastError: result.error },
      'status',
    );
  }

  /** The outcome of a fetch of released ideas: what Settings shows, nothing else. */
  noteIdeas(result: { ok: true; at: number; written: number; problems: BridgeIdeaProblem[] } | { ok: false; error: string }): void {
    this.ideas = result.ok
      ? { lastAt: result.at, arrived: this.ideas.arrived + result.written, error: null, problems: result.problems }
      : { ...this.ideas, error: result.error };
    for (const listener of this.listeners) listener('status');
  }

  /** `config`: the owner changed something; `status`: only the outcome of a report did, which the reporter ignores. */
  onChange(listener: (kind: 'config' | 'status') => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private commit(next: Stored, kind: 'config' | 'status' = 'config'): void {
    this.state = next;
    if (kind === 'config') this.changes += 1;
    try {
      writeJsonAtomic(this.file, this.state);
    } catch {
      // A choice that does not survive a restart is a convenience lost, not an error to raise.
    }
    for (const listener of this.listeners) listener(kind);
  }
}
