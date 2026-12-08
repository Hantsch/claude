/**
 * `ActivityService`: keeps what the session logs say about the owner's work - the report of the
 * Statistics view and each project's last activity (the Projects view).
 *
 * A pass lists the session logs of every Claude home in use, reads the ones that are new or grew
 * (from where the last read stopped, see `reduce.ts`) and emits `activity` while it goes and when
 * it ends. The reduced sessions are handed to `save` after a pass that changed something and come
 * back through `load` at the next start, so only the first pass ever reads every log. Passes are
 * serialized, run at start, on a timer and on demand, one log at a time and in the background.
 *
 * What a log said is kept when the log is gone. Claude Code removes old session logs (after 30
 * days unless configured otherwise), and statistics that forgot with it could never look further
 * back than that; the saved sessions are therefore the history, not only a cache.
 *
 * Reading only: this file opens no file for writing; `save` belongs to the caller.
 */

import { EventEmitter } from 'node:events';
import type { HostRoot } from '../hosts/roots.ts';
import { buildReport, type KnownProject } from './aggregate.ts';
import { cloneSessionActivity, createSessionActivity, reviveSession, type SessionActivity } from './reduce.ts';
import { listTranscripts, readInto, type TranscriptFile } from './scan.ts';
import type { ActivityReport } from './types.ts';

/**
 * Bumped when the reduction changes what it keeps: an older cache is read again from the logs.
 * That drops the history of logs that are gone, so prefer a reduction that can read the old
 * entries over a bump.
 */
export const ACTIVITY_CACHE_VERSION = 1;

/** What `save` gets and `load` returns. */
export interface ActivityCache {
  version: number;
  sessions: SessionActivity[];
}

const DEFAULT_REFRESH_MS = 10 * 60_000;
/** While a pass reads, `activity` is emitted at most this often. */
const PROGRESS_EVERY_MS = 1_000;

type Root = Pick<HostRoot, 'id' | 'claudeDir'>;

export interface ActivityServiceOptions {
  /** The Claude homes in use right now, read on every pass. */
  roots: () => readonly Root[];
  /** The projects a session folder can belong to. Must be cheap and must not throw. */
  knownProjects: () => readonly KnownProject[];
  /** The cache of the last run; anything that is not one is ignored. */
  load?: () => unknown;
  save?: (cache: ActivityCache) => void;
  now?: () => number;
  /** Interval of the background pass; default 10 minutes, 0 = no timer. */
  refreshMs?: number;
  /** Seams for tests. */
  list?: (root: Root) => Promise<TranscriptFile[] | null>;
  read?: (state: SessionActivity, file: TranscriptFile) => Promise<void>;
}

export class ActivityService {
  private readonly emitter = new EventEmitter();
  private readonly now: () => number;
  private readonly list: NonNullable<ActivityServiceOptions['list']>;
  private readonly read: NonNullable<ActivityServiceOptions['read']>;
  private readonly sessions = new Map<string, SessionActivity>();

  private indexing = false;
  private filesDone = 0;
  private filesTotal = 0;
  private scannedAt: number | null = null;
  /** Bumped whenever a session changed: the report and the cache follow it. */
  private version = 0;
  private savedVersion = 0;
  private report: { stamp: string; value: ActivityReport } | null = null;
  private emittedKnown = '';

  private timer: ReturnType<typeof setInterval> | null = null;
  private running: Promise<void> | null = null;
  private disposed = false;

  constructor(private readonly options: ActivityServiceOptions) {
    this.now = options.now ?? Date.now;
    this.list = options.list ?? listTranscripts;
    this.read = options.read ?? readInto;
    this.restore();
  }

  on(event: 'activity', listener: () => void): this {
    this.emitter.on(event, listener);
    return this;
  }

  off(event: 'activity', listener: () => void): this {
    this.emitter.off(event, listener);
    return this;
  }

  /** The first pass, then the timer. */
  async start(): Promise<void> {
    if (this.disposed || this.timer !== null) return;
    const ms = this.options.refreshMs ?? DEFAULT_REFRESH_MS;
    if (ms > 0) {
      this.timer = setInterval(() => void this.refresh(), ms);
      this.timer.unref?.();
    }
    await this.refresh();
  }

  /**
   * One pass over the session logs. A call while one runs joins it. With `maxAgeMs`, a pass that
   * ended less than that long ago is good enough and nothing is read.
   */
  async refresh(options: { maxAgeMs?: number } = {}): Promise<void> {
    if (this.disposed) return;
    if (this.running !== null) return this.running;
    if (options.maxAgeMs !== undefined && this.scannedAt !== null && this.now() - this.scannedAt < options.maxAgeMs) return;
    this.running = this.pass()
      .catch(() => undefined)
      .finally(() => {
        this.running = null;
        if (this.indexing) {
          this.indexing = false;
          this.emit();
        }
      });
    return this.running;
  }

  /** The report for the projects known right now; rebuilt only when a session or that list changed. */
  getReport(): ActivityReport {
    const known = this.safeKnown();
    const stamp = `${this.version}|${this.indexing ? 1 : 0}|${this.filesDone}/${this.filesTotal}|${this.scannedAt ?? ''}|${knownStamp(known)}`;
    if (this.report === null || this.report.stamp !== stamp) {
      this.report = {
        stamp,
        value: buildReport(this.sessions.values(), known, {
          indexing: this.indexing,
          filesDone: this.filesDone,
          filesTotal: this.filesTotal,
          scannedAt: this.scannedAt,
        }),
      };
    }
    return this.report.value;
  }

  /** The known projects changed (a repository scan ended): emits when that changes the report. */
  projectsChanged(): void {
    if (this.disposed || this.sessions.size === 0) return;
    if (knownStamp(this.safeKnown()) !== this.emittedKnown) this.emit();
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.emitter.removeAllListeners();
  }

  // --- internals ---

  private restore(): void {
    let raw: unknown;
    try {
      raw = this.options.load?.();
    } catch {
      return;
    }
    if (raw === null || typeof raw !== 'object') return;
    const cache = raw as { version?: unknown; sessions?: unknown };
    if (cache.version !== ACTIVITY_CACHE_VERSION || !Array.isArray(cache.sessions)) return;
    for (const entry of cache.sessions) {
      const session = reviveSession(entry);
      if (session !== null) this.sessions.set(session.path, session);
    }
  }

  private safeKnown(): readonly KnownProject[] {
    try {
      return this.options.knownProjects();
    } catch {
      return [];
    }
  }

  private emit(): void {
    if (this.disposed) return;
    this.emittedKnown = knownStamp(this.safeKnown());
    this.emitter.emit('activity');
  }

  private async pass(): Promise<void> {
    // A session whose log is not found stays as it is: the log was cleaned up, or its home
    // cannot be listed right now (a WSL distro that stopped).
    const files: TranscriptFile[] = [];
    for (const root of this.options.roots()) {
      const found = await this.list(root);
      if (this.disposed) return;
      if (found !== null) files.push(...found);
    }

    // The newest first: what was worked on last is what the owner looks for first.
    const changed = files
      .filter((file) => {
        const known = this.sessions.get(file.path);
        return known === undefined || known.size !== file.size || known.mtimeMs !== file.mtimeMs;
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    this.filesDone = 0;
    this.filesTotal = changed.length;
    if (changed.length > 0) {
      this.indexing = true;
      this.emit();
    }

    let emittedAt = this.now();
    for (const file of changed) {
      if (this.disposed) return;
      const known = this.sessions.get(file.path);
      // A log shorter than what was read of it was rewritten: it is read from the start. The
      // read goes into a copy, so one that fails halfway changes nothing.
      const state =
        known !== undefined && file.size >= known.offset ? cloneSessionActivity(known) : createSessionActivity(file.path, file.host);
      try {
        await this.read(state, file);
        this.sessions.set(file.path, state);
        this.version += 1;
      } catch {
        // Unreadable right now (locked, gone between the listing and the read): what was read
        // of it before stays, and the next pass tries again.
      }
      this.filesDone += 1;
      if (this.now() - emittedAt >= PROGRESS_EVERY_MS) {
        emittedAt = this.now();
        this.emit();
      }
      // One turn of the event loop between two logs, so the app stays responsive.
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    if (this.disposed) return;

    this.indexing = false;
    this.scannedAt = this.now();
    if (this.version !== this.savedVersion) {
      this.savedVersion = this.version;
      try {
        this.options.save?.({ version: ACTIVITY_CACHE_VERSION, sessions: [...this.sessions.values()] });
      } catch {
        // A cache that could not be written costs the next start a full read, nothing else.
      }
    }
    this.emit();
  }
}

function knownStamp(known: readonly KnownProject[]): string {
  return known.map((project) => project.key).join('\n');
}
