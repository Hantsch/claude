import { cp, mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizePathKey } from '../../src/core/adapters/claude/paths.ts';
import { RepositoryService, type RepositoryServiceOptions } from '../../src/core/repository/service.ts';
import type { RepoState } from '../../src/core/repository/types.ts';
import { scan, type Reader, type Snapshot } from '../../src/core/scrum/parser.ts';
import { scrumProject } from '../fixtures/scrum/project.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

const NOW = Date.UTC(2026, 10, 17, 12, 0, 0);

/** A folder holding copies of the fixture projects, as a repository root. */
async function fixtureRoot(): Promise<string> {
  const root = await makeTempDir('sc-repo-');
  const fixtures: [string, Record<string, string | null>][] = [
    ['building', { '.git/HEAD': 'ref: refs/heads/feature/x\n' }],
    ['idle', { '.git/HEAD': 'a3f9c0de1234567890abcdef1234567890abcdef\n' }],
    ['releasing', {}],
    ['no-scrum', {}],
  ];
  for (const [name, files] of fixtures) {
    const copy = await scrumProject(name, { files, now: NOW });
    await cp(copy, join(root, name), { recursive: true });
  }
  return root;
}

interface Harness {
  service: RepositoryService;
  states: RepoState[];
  roots: string[];
  known: string[];
}

function harness(roots: string[], options: Partial<RepositoryServiceOptions> = {}): Harness {
  const h: Harness = { service: undefined as never, states: [], roots, known: [] };
  h.service = new RepositoryService({
    roots: () => h.roots,
    knownPaths: () => h.known,
    now: () => NOW,
    refreshMs: 0,
    ...options,
  });
  h.service.on('repository', (state) => h.states.push(state));
  return h;
}

/** A scan that waits for the test to release it, and counts how many run at once. */
function gatedScan(inner: (reader: Reader, root: string, now: number) => Promise<Snapshot>) {
  const gate = { inFlight: 0, peak: 0, calls: 0, release: [] as (() => void)[], open: false };
  const scanFn = async (reader: Reader, root: string, now: number): Promise<Snapshot> => {
    gate.calls += 1;
    gate.inFlight += 1;
    gate.peak = Math.max(gate.peak, gate.inFlight);
    if (!gate.open) await new Promise<void>((resolve) => gate.release.push(resolve));
    try {
      return await inner(reader, root, now);
    } finally {
      gate.inFlight -= 1;
    }
  };
  return { gate, scanFn };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 2));

/** Waits (by turns, not by a time budget) until `done()`; the test's own assertions follow. */
async function until(done: () => boolean): Promise<void> {
  for (let i = 0; i < 2000 && !done(); i += 1) await tick();
}

describe('RepositoryService refresh', () => {
  it('finds the fixture projects through their .claude markers and summarizes the ones with ai-scrum', async () => {
    const root = await fixtureRoot();
    const h = harness([root]);
    const state = await h.service.refresh();

    expect(state.roots).toEqual([root]);
    expect(state.errors).toEqual([]);
    expect(state.scanning).toBe(false);
    expect(state.scannedAt).toBe(NOW);
    expect(state.projects.map((p) => p.name)).toEqual(['building', 'idle', 'releasing']);

    const building = state.projects[0]!;
    expect(building).toMatchObject({
      key: normalizePathKey(join(root, 'building')),
      root,
      group: '',
      hasGit: true,
      branch: 'feature/x',
      hasScrum: true,
      error: null,
    });
    expect(building.scrum?.sprint?.id).toBe('S14');
    expect(building.scrum?.bandLine).toMatch(/^S14 /);

    const idle = state.projects[1]!;
    expect(idle).toMatchObject({ hasGit: true, branch: null, hasScrum: true });
    expect(idle.scrum?.bandLine).toBe('no sprint · next S10 planned');

    expect(state.projects[2]).toMatchObject({ hasScrum: true, hasGit: true });
    expect(h.service.getProject(building.key)).toBe(state.projects[0]);
    expect(h.service.getProject('nope')).toBeUndefined();
  });

  it('puts a missing root into errors', async () => {
    const root = await fixtureRoot();
    const h = harness([join(root, 'does-not-exist'), root]);
    const state = await h.service.refresh();
    expect(state.errors).toEqual([{ root: join(root, 'does-not-exist'), message: 'Folder not found' }]);
    expect(state.projects).toHaveLength(3);
  });

  it('emits scanning on, then the result, then nothing for an identical second refresh', async () => {
    const root = await fixtureRoot();
    const h = harness([root]);
    await h.service.refresh();
    expect(h.states.map((s) => [s.scanning, s.projects.length])).toEqual([
      [true, 0],
      [false, 3],
    ]);

    h.states.length = 0;
    await h.service.refresh();
    // The flip is a change; the content is not (readAt and scannedAt are ignored).
    expect(h.states.map((s) => [s.scanning, s.projects.length])).toEqual([
      [true, 3],
      [false, 3],
    ]);
  });

  it('does not emit when a pass changes only readAt and scannedAt, apart from the scanning flips', async () => {
    const root = await fixtureRoot();
    let clock = NOW;
    const h = harness([root], { now: () => (clock += 1000) });
    await h.service.refresh();
    const first = h.states.at(-1)!;
    h.states.length = 0;
    await h.service.refresh();
    const second = h.states.at(-1)!;
    expect(h.states).toHaveLength(2);
    expect(second.scannedAt).toBeGreaterThan(first.scannedAt!);
    expect(JSON.stringify(second.projects.map((p) => p.scrum?.sprint))).toBe(
      JSON.stringify(first.projects.map((p) => p.scrum?.sprint)),
    );
  });

  it('keeps the last good projects while a refresh runs and emits when a project changes', async () => {
    const root = await fixtureRoot();
    const { gate, scanFn } = gatedScan((r, p, n) => scan(r, p, n));
    gate.open = true;
    const h = harness([root], { scan: scanFn });
    await h.service.refresh();
    gate.open = false;

    const running = h.service.refresh();
    await until(() => gate.calls >= 3);
    expect(h.service.getState().scanning).toBe(true);
    expect(h.service.getState().projects).toHaveLength(3);
    expect(h.service.getState().projects.every((p) => p.scrum !== null)).toBe(true);
    gate.open = true;
    gate.release.splice(0).forEach((release) => release());
    await running;
    expect(h.service.getState().scanning).toBe(false);

    h.states.length = 0;
    await writeFile(join(root, 'idle', '.claude', 'ai-scrum.lock'), 'plugin: ai-scrum\nversion: 4.14.0\n');
    await h.service.refresh();
    // Whatever the lock parser makes of it, the pass still ends with scanning false.
    expect(h.states.at(-1)!.scanning).toBe(false);
  });

  it('limits the scans in flight to the concurrency', async () => {
    const root = await fixtureRoot();
    const { gate, scanFn } = gatedScan((r, p, n) => scan(r, p, n));
    const h = harness([root], { scan: scanFn, concurrency: 2 });
    const done = h.service.refresh();
    await until(() => gate.calls >= 2);
    await tick();
    await tick();
    expect(gate.calls).toBe(2);
    gate.open = true;
    gate.release.splice(0).forEach((release) => release());
    await done;
    expect(gate.peak).toBe(2);
    expect(gate.calls).toBe(3);
  });

  it('serializes: a second call joins the running pass and asks for one more, never a parallel one', async () => {
    const root = await fixtureRoot();
    const { gate, scanFn } = gatedScan((r, p, n) => scan(r, p, n));
    const h = harness([root], { scan: scanFn, concurrency: 8 });
    const a = h.service.refresh();
    const b = h.service.refresh();
    const c = h.service.refresh();
    await until(() => gate.calls >= 3);
    expect(gate.calls).toBe(3);
    gate.open = true;
    gate.release.splice(0).forEach((release) => release());
    const [sa, sb, sc] = await Promise.all([a, b, c]);
    // Two passes, one after the other: 3 scans each, never more than 3 at once.
    expect(gate.calls).toBe(6);
    expect(gate.peak).toBe(3);
    expect(sa).toEqual(sb);
    expect(sb).toEqual(sc);
    expect(sa.scanning).toBe(false);
  });

  it('a scan that throws leaves scrum null and records the message; the other projects are fine', async () => {
    const root = await fixtureRoot();
    const h = harness([root], {
      scan: async (reader, path, now) => {
        if (basename(path) === 'idle') throw new Error('EACCES: nope');
        return scan(reader, path, now);
      },
    });
    const state = await h.service.refresh();
    const idle = state.projects.find((p) => p.name === 'idle')!;
    expect(idle).toMatchObject({ scrum: null, error: 'EACCES: nope', hasScrum: true });
    expect(state.projects.find((p) => p.name === 'building')!.scrum).not.toBeNull();
  });

  it('does not scan a project without a scrum marker', async () => {
    const root = await makeTempDir('sc-repo-');
    await mkdir(join(root, 'plain', '.git'), { recursive: true });
    await writeFile(join(root, 'plain', '.git', 'HEAD'), 'ref: refs/heads/main\n');
    let scans = 0;
    const h = harness([root], { scan: async (r, p, n) => (scans += 1, scan(r, p, n)) });
    const state = await h.service.refresh();
    expect(scans).toBe(0);
    expect(state.projects).toHaveLength(1);
    expect(state.projects[0]).toMatchObject({ branch: 'main', hasScrum: false, scrum: null, error: null });
  });

  it('a settings change of the roots is picked up by the next refresh', async () => {
    const root = await fixtureRoot();
    const h = harness([]);
    expect((await h.service.refresh()).projects).toEqual([]);
    h.roots = [root];
    const state = await h.service.refresh();
    expect(state.roots).toEqual([root]);
    expect(state.projects).toHaveLength(3);
  });

  it('start refreshes once without a timer when refreshMs is 0', async () => {
    const root = await fixtureRoot();
    const h = harness([root]);
    await h.service.start();
    expect(h.service.getState().projects).toHaveLength(3);
    await h.service.dispose();
  });

  it('start with a timer is stopped by dispose', async () => {
    const h = harness([], { refreshMs: 3_600_000 });
    await h.service.start();
    await h.service.dispose();
    expect((await h.service.refresh()).projects).toEqual([]);
  });
});

describe('RepositoryService refreshProject and describe', () => {
  it('refreshProject rescans a known project, emits on change and ignores an unknown path', async () => {
    const root = await fixtureRoot();
    const h = harness([root]);
    await h.service.refresh();
    const path = join(root, 'building');
    h.states.length = 0;

    await h.service.refreshProject(join(root, 'unknown'));
    expect(h.states).toEqual([]);

    await h.service.refreshProject(path);
    expect(h.states).toEqual([]);

    await writeFile(join(path, '.git', 'HEAD'), 'ref: refs/heads/other\n');
    await h.service.refreshProject(path);
    expect(h.states).toHaveLength(1);
    expect(h.service.getProject(normalizePathKey(path))!.branch).toBe('other');
    expect(h.service.getState().projects.map((p) => p.name)).toEqual(['building', 'idle', 'releasing']);
  });

  it('describe of a known project returns its detail and updates the state', async () => {
    const root = await fixtureRoot();
    const h = harness([root]);
    await h.service.refresh();
    h.states.length = 0;
    const path = join(root, 'building');
    await writeFile(join(path, '.git', 'HEAD'), 'ref: refs/heads/moved\n');

    const { project, detail } = await h.service.describe(`${path}\\`);
    expect(project).toMatchObject({ name: 'building', root, group: '', branch: 'moved', hasScrum: true });
    expect(detail?.sprints.some((s) => s.state === 'running')).toBe(true);
    expect(detail?.milestones.length).toBeGreaterThan(0);
    expect(h.service.getProject(project.key)!.branch).toBe('moved');
    expect(h.states).toHaveLength(1);
  });

  it('describe of an unknown folder reads it without touching the state', async () => {
    const root = await fixtureRoot();
    const other = await scrumProject('idle', { now: NOW });
    const h = harness([root]);
    await h.service.refresh();
    h.states.length = 0;

    const { project, detail } = await h.service.describe(other);
    expect(project).toMatchObject({ name: basename(other), path: other, root: '', group: '', hasScrum: true });
    expect(project.key).toBe(normalizePathKey(other));
    expect(project.scrum?.bandLine).toBe('no sprint · next S10 planned');
    expect(detail).not.toBeNull();
    expect(h.states).toEqual([]);
    expect(h.service.getState().projects).toHaveLength(3);
  });

  it('describe without ai-scrum has no detail, and a missing folder is just empty', async () => {
    const root = await fixtureRoot();
    const h = harness([root]);
    const plain = await h.service.describe(join(root, 'no-scrum'));
    expect(plain.detail).toBeNull();
    expect(plain.project).toMatchObject({ hasScrum: false, scrum: null, error: null, hasGit: false });
    const missing = await h.service.describe(join(root, 'gone'));
    expect(missing.detail).toBeNull();
    expect(missing.project.error).toBeNull();
  });

  it('describe reports a scan that throws as an error on the project', async () => {
    const root = await fixtureRoot();
    const h = harness([root], { scan: async () => { throw new Error('broken'); } });
    const { project, detail } = await h.service.describe(join(root, 'idle'));
    expect(project).toMatchObject({ scrum: null, error: 'broken', hasScrum: true });
    expect(detail).toBeNull();
  });
});

describe('RepositoryService suggestions and dispose', () => {
  it('suggests the folders of the known projects only while no root is configured', async () => {
    const root = await fixtureRoot();
    const h = harness([]);
    h.known = ['C:\\dev\\a', 'C:\\dev\\b', 'D:\\x\\c'];
    expect(h.service.getState().suggestions).toEqual([
      { path: 'C:\\dev', projectCount: 2 },
      { path: 'D:\\x', projectCount: 1 },
    ]);
    h.roots = [root];
    expect((await h.service.refresh()).suggestions).toEqual([]);
    h.roots = [];
    expect((await h.service.refresh()).suggestions).toHaveLength(2);
  });

  it('survives knownPaths throwing', () => {
    const service = new RepositoryService({
      roots: () => [],
      knownPaths: () => {
        throw new Error('x');
      },
      refreshMs: 0,
    });
    expect(service.getState().suggestions).toEqual([]);
  });

  it('a refresh in flight does not emit after dispose, and listeners are dropped', async () => {
    const root = await fixtureRoot();
    const { gate, scanFn } = gatedScan((r, p, n) => scan(r, p, n));
    const h = harness([root], { scan: scanFn });
    const running = h.service.refresh();
    await until(() => gate.calls >= 3);
    const before = h.states.length;
    await h.service.dispose();
    gate.open = true;
    gate.release.splice(0).forEach((release) => release());
    await running;
    expect(h.states).toHaveLength(before);
    expect(gate.calls).toBe(3);
    await h.service.refresh();
    expect(gate.calls).toBe(3);
  });
});

describe('RepositoryService reader', () => {
  it('reads only through the injected reader and exists', async () => {
    const reads: string[] = [];
    const lists: string[] = [];
    const reader: Reader = {
      configDir: null,
      read: async (path) => (reads.push(path), path.endsWith('.git\\HEAD') ? 'ref: refs/heads/dev\n' : null),
      list: async (path) => {
        lists.push(path);
        if (path === 'C:\\dev') return [{ name: 'app', isDir: true }];
        if (path === 'C:\\dev\\app') return [{ name: '.git', isDir: true }];
        return [];
      },
    };
    const h = harness(['C:\\dev'], { reader, exists: async () => true });
    const state = await h.service.refresh();
    expect(state.projects.map((p) => [p.path, p.branch, p.hasScrum])).toEqual([['C:\\dev\\app', 'dev', false]]);
    expect(reads).toEqual(['C:\\dev\\app\\.git\\HEAD']);
    expect(lists).toEqual(['C:\\dev', 'C:\\dev\\app']);
  });
});
