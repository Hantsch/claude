/**
 * The repository: the projects that live in the owner's development folders (the
 * `repositories.roots` setting), found by looking at the folders themselves rather than at what
 * Claude Code has seen. A root's child directories are projects when they hold `.git`,
 * `.claude/ai-scrum.md` or `.claude/ai-scrum.lock`; a child that is none is a group whose own
 * children are looked at, nothing deeper. Every project with ai-scrum state is read with the one
 * parser (`core/scrum/parser.ts`) and summarized for the tiles; the project page asks for a fresh
 * read of a single folder (`describe`). Refreshes are serialized, run at start, on a timer and on
 * demand, and emit `repository` when the state changed. Reading only: nothing here opens a file
 * for writing.
 */

import { EventEmitter } from 'node:events';
import { basename } from 'node:path';
import { normalizePathKey } from '../adapters/claude/paths.ts';
import {
  scan as defaultScan,
  markdownSections,
  scanDoneStories,
  scanFootprint,
  scanStory,
  scrumPaths,
} from '../scrum/parser.ts';
import type { Footprint, FootprintItem, Reader, Snapshot, StoryDetail, StorySection } from '../scrum/parser.ts';
import { createFsReader, listTree } from '../scrum/reader.ts';
import { summarize } from '../scrum/summarize.ts';
import { projectDetail } from './detail.ts';
import { directoryExists, discoverProjects, inspectFolder } from './discover.ts';
import type { DirExists, FoundProject } from './discover.ts';
import { cleanupBlocker, storageSummary } from './story.ts';
import { suggestRoots } from './suggest.ts';
import type { DoneStoryView, ProjectDetail, RepoProject, RepoState, StorageSummary } from './types.ts';

const DEFAULT_REFRESH_MS = 5 * 60_000;
const DEFAULT_CONCURRENCY = 4;
/** A project's files are measured again after this long; the figure changes slowly. */
const DEFAULT_STORAGE_TTL_MS = 30 * 60_000;
/** ...and sooner for the project whose page is open. */
const PAGE_STORAGE_TTL_MS = 5 * 60_000;
/** Measuring reads more than a scan does, so fewer run at once. */
const STORAGE_CONCURRENCY = 2;

/** A story read for its page: the parser's detail, the linked prototypes' records, and the folder the pages are served from. */
export interface StoryRead {
  detail: StoryDetail;
  /** The text of each linked prototype's record as sections, by prototype id. */
  docs: Map<string, StorySection[]>;
  /** The prototypes folder, absolute. */
  prototypesDir: string;
}

/** What a cleanup may remove right now, from a read made for it. */
export interface CleanupRead {
  history: FootprintItem[];
  /** Why nothing may be removed now (a sprint or a release check runs); null otherwise. */
  blocked: string | null;
}

export interface RepositoryServiceOptions {
  /** The configured roots, read on every refresh. */
  roots: () => readonly string[];
  /** Paths of the active projects: only used to suggest roots while none is configured. */
  knownPaths?: () => readonly string[];
  /** Claude Code config dir for the default reader. */
  configDir?: string | null;
  reader?: Reader;
  scan?: (reader: Reader, root: string, now: number) => Promise<Snapshot>;
  now?: () => number;
  /** Full refresh interval; default 5 minutes, 0 = no timer. */
  refreshMs?: number;
  /** Scans in flight at once; default 4. */
  concurrency?: number;
  /** Whether a path is a directory. Default: a read-only `stat`. */
  exists?: DirExists;
  /** Measures a project's ai-scrum files. Default: the parser over a read-only walk; `null` measures nothing. */
  footprint?: ((root: string) => Promise<Footprint>) | null;
  /** How long a measurement stands; default 30 minutes. */
  storageTtlMs?: number;
}

/** What `readProject` needs to know about a folder. */
type Located = Pick<FoundProject, 'key' | 'path' | 'name' | 'root' | 'group' | 'hasGit' | 'hasScrumMarker'>;

/** The state without what changes on every pass (`readAt`, `scannedAt`): is it a different state? */
function fingerprint(state: RepoState): string {
  return JSON.stringify({ ...state, scannedAt: null }, (key, value: unknown) =>
    key === 'readAt' || key === 'measuredAt' ? undefined : value,
  );
}

async function runLimited<T>(items: readonly T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) await fn(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(limit, 1), items.length) }, worker));
}

export class RepositoryService {
  private readonly emitter = new EventEmitter();
  private readonly reader: Reader;
  private readonly scanFn: NonNullable<RepositoryServiceOptions['scan']>;
  private readonly now: () => number;
  private readonly exists: DirExists;
  private readonly footprintFn: ((root: string) => Promise<Footprint>) | null;
  /** The last measurement per project key; it outlives a rescan. */
  private readonly storage = new Map<string, StorageSummary>();
  private measuring: Promise<void> | null = null;
  /** The last read of each project with ai-scrum, by project key: what the bridge builds its report from. */
  private readonly snapshots = new Map<string, Snapshot>();
  private state: RepoState;
  private lastEmitted = '';
  private timer: ReturnType<typeof setInterval> | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private disposed = false;

  constructor(private readonly options: RepositoryServiceOptions) {
    this.reader = options.reader ?? createFsReader(options.configDir ?? null);
    this.scanFn = options.scan ?? defaultScan;
    this.now = options.now ?? Date.now;
    this.exists = options.exists ?? directoryExists;
    this.footprintFn =
      options.footprint === undefined ? (root) => scanFootprint({ ...this.reader, tree: listTree }, root) : options.footprint;
    this.state = this.emptyState();
    this.lastEmitted = fingerprint(this.getState());
  }

  on(event: 'repository', listener: (state: RepoState) => void): this {
    this.emitter.on(event, listener);
    return this;
  }

  off(event: 'repository', listener: (state: RepoState) => void): this {
    this.emitter.off(event, listener);
    return this;
  }

  /** First refresh, then the timer. */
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
   * Discovery plus the scans. Serialized like `ProjectsService.recompute`: a call while one runs
   * joins it and asks for one more pass. Emits `repository` when the state changed, and when
   * `scanning` flips.
   */
  async refresh(): Promise<RepoState> {
    if (this.disposed) return this.getState();
    if (this.running !== null) {
      this.again = true;
      await this.running;
      return this.getState();
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          await this.pass();
        } while (this.again && !this.disposed);
      } catch {
        // A failed pass keeps the previous projects; the next one tries again.
      } finally {
        this.running = null;
        if (!this.disposed && this.state.scanning) {
          this.state = { ...this.state, scanning: false };
          this.emitIfChanged();
        }
      }
    })();
    await this.running;
    return this.getState();
  }

  /** Rescans one known project; a no-op for an unknown path. */
  async refreshProject(path: string): Promise<void> {
    const key = normalizePathKey(path);
    if (this.running !== null) await this.running;
    const known = this.getProject(key);
    if (known === undefined || this.disposed) return;
    const { project } = await this.readFolder(known.path, known);
    this.replaceProject(project);
    this.emitter.emit('scanned');
  }

  getState(): RepoState {
    return {
      ...this.state,
      suggestions: this.state.roots.length === 0 ? suggestRoots(this.safeKnownPaths()) : [],
    };
  }

  /** The projects read by the last full pass, with their snapshots; null until one has finished. For the bridge. */
  getSnapshots(): { key: string; name: string; path: string; snapshot: Snapshot }[] | null {
    if (this.state.scannedAt === null) return null;
    const out: { key: string; name: string; path: string; snapshot: Snapshot }[] = [];
    for (const project of this.state.projects) {
      const snapshot = this.snapshots.get(project.key);
      if (snapshot !== undefined) out.push({ key: project.key, name: project.name, path: project.path, snapshot });
    }
    return out;
  }

  /** A full pass has finished and its projects are in `getSnapshots`. */
  onScanned(listener: () => void): () => void {
    this.emitter.on('scanned', listener);
    return () => this.emitter.off('scanned', listener);
  }

  getProject(key: string): RepoProject | undefined {
    return this.state.projects.find((p) => p.key === key);
  }

  /**
   * A fresh read of one folder, in a root or not: the project and its detail. Updates the state
   * when it is a known project.
   */
  async describe(path: string): Promise<ProjectDetail> {
    const trimmed = path.replace(/[\\/]+$/, '');
    const known = this.getProject(normalizePathKey(trimmed));
    const { project, snapshot } = await this.readFolder(trimmed, known);
    if (known !== undefined && !this.disposed) {
      this.replaceProject(project);
      this.emitter.emit('scanned');
    }
    // The page shows the last figure at once; a stale one is measured behind it.
    const measuredAt = project.storage?.measuredAt ?? Number.NEGATIVE_INFINITY;
    if (project.hasScrum && this.now() - measuredAt >= PAGE_STORAGE_TTL_MS) void this.measure(project.path);
    return { project, detail: snapshot !== null && snapshot.hasScrum ? projectDetail(snapshot) : null };
  }

  /** One story of a project, read fresh, with the records of its prototypes; null for an unknown id. */
  async story(path: string, id: string): Promise<StoryRead | null> {
    const root = path.replace(/[\\/]+$/, '');
    const detail = await scanStory(this.reader, root, id);
    if (detail === null) return null;
    const docs = new Map<string, StorySection[]>();
    for (const proto of detail.prototypes) {
      const text = proto.doc === null ? null : await this.reader.read(`${root}/${proto.doc}`);
      if (text !== null) docs.set(proto.id, markdownSections(text));
    }
    return { detail, docs, prototypesDir: (await scrumPaths(this.reader, root)).prototypes };
  }

  /** The finished stories of a project, newest first. */
  async doneStories(path: string): Promise<DoneStoryView[]> {
    return (await scanDoneStories(this.reader, path.replace(/[\\/]+$/, ''))).map((story) => ({ ...story }));
  }

  /**
   * Measures one project's ai-scrum files now and keeps the figure; null when measuring is off
   * or the folders could not be read.
   */
  async measure(path: string): Promise<Footprint | null> {
    if (this.footprintFn === null || this.disposed) return null;
    const root = path.replace(/[\\/]+$/, '');
    try {
      const footprint = await this.footprintFn(root);
      if (this.disposed) return null;
      const key = normalizePathKey(root);
      const summary = storageSummary(footprint, this.now());
      this.storage.set(key, summary);
      const known = this.getProject(key);
      if (known !== undefined && known.hasScrum) this.replaceProject({ ...known, storage: summary });
      return footprint;
    } catch {
      return null;
    }
  }

  /**
   * What a cleanup may remove in a project, from a scan and a measurement made now. Null when
   * the project has no ai-scrum state or could not be read.
   */
  async cleanupRead(path: string): Promise<CleanupRead | null> {
    const root = path.replace(/[\\/]+$/, '');
    try {
      const snapshot = await this.scanFn(this.reader, root, this.now());
      const footprint = snapshot.hasScrum ? await this.measure(root) : null;
      if (footprint === null) return null;
      return { history: footprint.history, blocked: cleanupBlocker(snapshot) };
    } catch {
      return null;
    }
  }

  /** Resolves when no measurement is under way: for tests and for a caller that wants the figures now. */
  async whenMeasured(): Promise<void> {
    while (this.measuring !== null) await this.measuring;
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.emitter.removeAllListeners();
  }

  // --- internals ---

  private emptyState(): RepoState {
    return {
      roots: [...this.options.roots()],
      suggestions: [],
      projects: [],
      scanning: false,
      scannedAt: null,
      errors: [],
    };
  }

  private safeKnownPaths(): readonly string[] {
    try {
      return this.options.knownPaths?.() ?? [];
    } catch {
      return [];
    }
  }

  private emitIfChanged(): void {
    if (this.disposed) return;
    const state = this.getState();
    const print = fingerprint(state);
    if (print === this.lastEmitted) return;
    this.lastEmitted = print;
    this.emitter.emit('repository', state);
  }

  private replaceProject(project: RepoProject): void {
    const index = this.state.projects.findIndex((p) => p.key === project.key);
    if (index < 0) return;
    const projects = [...this.state.projects];
    projects[index] = project;
    this.state = { ...this.state, projects };
    this.emitIfChanged();
  }

  /** One discovery plus its scans. The projects are swapped in at the end, so the last good ones stay shown meanwhile. */
  private async pass(): Promise<void> {
    this.state = { ...this.state, roots: [...this.options.roots()], scanning: true };
    this.emitIfChanged();

    const found = await discoverProjects(this.reader.list, this.state.roots, this.exists);
    if (this.disposed) return;

    const results = new Array<RepoProject>(found.projects.length);
    await runLimited(found.projects.map((p, i) => ({ p, i })), this.options.concurrency ?? DEFAULT_CONCURRENCY, async ({ p, i }) => {
      if (this.disposed) return;
      results[i] = (await this.readProject(p)).project;
    });
    if (this.disposed) return;

    this.state = {
      ...this.state,
      projects: results,
      errors: found.errors,
      scannedAt: this.now(),
      scanning: this.again,
    };
    this.emitIfChanged();
    const known = new Set(results.map((project) => project.key));
    for (const key of this.snapshots.keys()) if (!known.has(key)) this.snapshots.delete(key);
    this.emitter.emit('scanned');
    this.measureStale();
  }

  /** Measures, behind the pass, the projects whose figure is missing or old; the tiles fill in as they arrive. */
  private measureStale(): void {
    if (this.footprintFn === null || this.measuring !== null || this.disposed) return;
    const ttl = this.options.storageTtlMs ?? DEFAULT_STORAGE_TTL_MS;
    const now = this.now();
    const due = this.state.projects.filter(
      (project) => project.hasScrum && now - (project.storage?.measuredAt ?? Number.NEGATIVE_INFINITY) >= ttl,
    );
    if (due.length === 0) return;
    this.measuring = runLimited(due, STORAGE_CONCURRENCY, async (project) => {
      await this.measure(project.path);
    }).finally(() => {
      this.measuring = null;
    });
  }

  /** Lists a folder and reads it; `known` supplies root and group. */
  private async readFolder(
    path: string,
    known: RepoProject | undefined,
  ): Promise<{ project: RepoProject; snapshot: Snapshot | null }> {
    const inspected = await inspectFolder(this.reader.list, path).catch(() => null);
    return this.readProject({
      key: normalizePathKey(path),
      path,
      name: known?.name ?? (basename(path) || path),
      root: known?.root ?? '',
      group: known?.group ?? '',
      hasGit: inspected?.hasGit ?? false,
      hasScrumMarker: inspected?.hasScrumMarker ?? false,
    });
  }

  private async readProject(found: Located): Promise<{ project: RepoProject; snapshot: Snapshot | null }> {
    const project: RepoProject = {
      key: found.key,
      path: found.path,
      name: found.name,
      root: found.root,
      group: found.group,
      hasGit: found.hasGit,
      branch: await this.readBranch(found.path),
      hasScrum: found.hasScrumMarker,
      scrum: null,
      storage: null,
      error: null,
    };
    if (!found.hasScrumMarker) return { project, snapshot: null };
    const now = this.now();
    try {
      const snapshot = await this.scanFn(this.reader, found.path, now);
      project.hasScrum = snapshot.hasScrum;
      if (snapshot.hasScrum) this.snapshots.set(found.key, snapshot);
      else this.snapshots.delete(found.key);
      if (snapshot.hasScrum) {
        project.scrum = summarize(snapshot, { now, hasWorkingSession: false });
        project.storage = this.storage.get(found.key) ?? null;
      }
      return { project, snapshot };
    } catch (error) {
      project.error = error instanceof Error ? error.message : String(error);
      return { project, snapshot: null };
    }
  }

  private async readBranch(path: string): Promise<string | null> {
    try {
      const sep = path.includes('\\') ? '\\' : '/';
      const head = await this.reader.read(`${path}${sep}.git${sep}HEAD`);
      const match = head === null ? null : /^ref:\s*refs\/heads\/(.+?)\s*$/m.exec(head);
      return match === null ? null : match[1]!;
    } catch {
      return null;
    }
  }
}
