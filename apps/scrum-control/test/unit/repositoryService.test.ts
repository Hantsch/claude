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
    // Measuring the files emits on its own; the tests that are about it turn it on.
    footprint: null,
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

describe('RepositoryService stories', () => {
  it('reads one story with its prototypes, their records and the folder the pages are served from', async () => {
    const root = await scrumProject('idle', {
      files: {
        'docs/prototypes/lights/index.html': '<title>Harbour lights</title>',
        'docs/prototypes/lights/b-night.html': '<title>At night</title>',
        'docs/prototypes/lights/README.md': '---\nstatus: approved\nstories: [40]\n---\n\n# Lights\n\nTwo variants.\n\n## Screens\n\n- day\n- night\n',
      },
      now: NOW,
    });
    const h = harness([]);
    const read = await h.service.story(`${root}\\`, '40');
    expect(read?.detail).toMatchObject({
      id: '040',
      title: 'Harbour lights',
      status: 'ready',
      path: 'docs/requirements/040-story.md',
      isFiled: false,
      criteriaDone: 0,
      criteriaTotal: 1,
      deliverablesDone: 0,
      deliverablesTotal: 2,
    });
    expect(read?.detail.sections.map((s) => s.key)).toEqual(['requirement', 'criteria', 'deliverables']);
    expect(read?.detail.prototypes.map((p) => [p.id, p.status, p.pages.map((page) => page.title)])).toEqual([
      ['lights', 'approved', ['Harbour lights', 'At night']],
    ]);
    expect(read?.docs.get('lights')?.map((s) => s.title)).toEqual(['', 'Screens']);
    expect(read?.prototypesDir.replace(/\\/g, '/')).toBe(`${root.replace(/\\/g, '/')}/docs/prototypes`);
    expect(await h.service.story(root, '999')).toBeNull();
  });

  it('lists the finished stories from the index, and a story that only the index knows comes back as its line', async () => {
    const root = await scrumProject('idle', { files: { 'docs/requirements/done/022-berths.md': '---\nid: 022\ntitle: Berth numbers\nstatus: done\n---\n' }, now: NOW });
    const h = harness([]);
    expect(await h.service.doneStories(root)).toEqual([
      { id: '022', title: 'Berth numbers', sprint: 'S09', result: 'ok', hasFile: true },
      { id: '021', title: 'Quay layout', sprint: 'S09', result: 'ok', hasFile: false },
    ]);
    const gone = await h.service.story(root, '021');
    expect(gone?.detail).toMatchObject({ id: '021', title: 'Quay layout', path: null, isFiled: true, sprint: 'S09', sections: [] });
    expect(await h.service.doneStories(join(root, 'nowhere'))).toEqual([]);
  });
});

describe('RepositoryService storage', () => {
  it('measures the ai-scrum files behind the pass and fills the figure in, once per time to live', async () => {
    const root = await fixtureRoot();
    const calls: string[] = [];
    let clock = NOW;
    let open = (): void => undefined;
    let gate: Promise<void> | null = new Promise<void>((resolve) => (open = resolve));
    const h = harness([root], {
      now: () => clock,
      storageTtlMs: 60_000,
      footprint: async (path) => {
        calls.push(basename(path));
        if (gate !== null) await gate;
        return {
          groups: [{ kind: 'stories', files: 4, bytes: 4000, historyFiles: 1, historyBytes: 1000 }],
          files: 4,
          bytes: 4000,
          history: [],
        };
      },
    });
    const first = await h.service.refresh();
    // The pass does not wait for the measuring: the tiles are there first.
    expect(first.projects.map((p) => p.storage)).toEqual([null, null, null]);
    open();
    gate = null;
    await h.service.whenMeasured();
    expect(calls.sort()).toEqual(['building', 'idle', 'releasing']);
    expect(h.service.getState().projects.map((p) => p.storage)).toEqual(
      Array.from({ length: 3 }, () => ({
        files: 4,
        bytes: 4000,
        historyFiles: 1,
        historyBytes: 1000,
        groups: [{ kind: 'stories', files: 4, bytes: 4000, historyFiles: 1, historyBytes: 1000 }],
        measuredAt: NOW,
      })),
    );
    // Each figure arrived as a change of its own.
    expect(h.states.filter((state) => state.projects.some((p) => p.storage !== null)).length).toBeGreaterThanOrEqual(3);

    // A pass within the time to live keeps the figures and measures nothing.
    calls.length = 0;
    h.states.length = 0;
    clock += 30_000;
    await h.service.refresh();
    await h.service.whenMeasured();
    expect(calls).toEqual([]);
    expect(h.service.getState().projects.every((p) => p.storage?.measuredAt === NOW)).toBe(true);
    // ...and a re-measurement that finds the same sizes is no change.
    clock += 60_000;
    await h.service.refresh();
    await h.service.whenMeasured();
    expect(calls.sort()).toEqual(['building', 'idle', 'releasing']);
    // Two passes, each with its scanning flag going on and off: nothing else was sent.
    expect(h.states.map((state) => state.scanning)).toEqual([true, false, true, false]);
  });

  it('measures real files: the folders the profile names, read-only', async () => {
    const root = await makeTempDir('sc-repo-');
    const copy = await scrumProject('idle', {
      files: {
        '.git/HEAD': 'ref: refs/heads/main\n',
        'docs/requirements/done/021-quay.md': 'x'.repeat(500),
        'docs/sprints/done/S09/progress.md': 'y'.repeat(300),
        'docs/sprints/done/S09/logs/gate.log': 'z'.repeat(200),
        // The newest finished sprint stays whole: /roadmap reads its review.
        'docs/sprints/done/S98/sprint.md': '---\nid: S98\nstatus: done\n---\n',
        'docs/sprints/done/S98/review.md': 'w'.repeat(400),
      },
      now: NOW,
    });
    await cp(copy, join(root, 'idle'), { recursive: true });
    const h = harness([root], { footprint: undefined });
    await h.service.refresh();
    await h.service.whenMeasured();
    const storage = h.service.getState().projects[0]!.storage!;
    expect(storage.groups.map((group) => [group.kind, group.historyFiles, group.historyBytes])).toEqual([
      ['stories', 1, 500],
      ['sprints', 2, 500],
      ['cards', 0, 0],
      ['prototypes', 0, 0],
    ]);
    expect([storage.historyFiles, storage.historyBytes]).toEqual([3, 1000]);
    expect(storage.files).toBeGreaterThan(8);
    expect(storage.measuredAt).toBe(NOW);
  });

  it('a project page gets the last figure at once and a stale one is measured behind it', async () => {
    const root = await fixtureRoot();
    let size = 100;
    let clock = NOW;
    const h = harness([root], {
      now: () => clock,
      footprint: async () => ({ groups: [], files: 1, bytes: size, history: [] }),
    });
    await h.service.refresh();
    await h.service.whenMeasured();
    const path = join(root, 'idle');

    size = 250;
    clock += 60_000;
    expect((await h.service.describe(path)).project.storage?.bytes).toBe(100);
    await tick();
    expect(h.service.getProject(normalizePathKey(path))!.storage?.bytes).toBe(100);

    clock += 10 * 60_000;
    expect((await h.service.describe(path)).project.storage?.bytes).toBe(100);
    await until(() => h.service.getProject(normalizePathKey(path))!.storage?.bytes === 250);
    expect(h.service.getProject(normalizePathKey(path))!.storage).toMatchObject({ bytes: 250, measuredAt: clock });
    // A folder without ai-scrum is never measured.
    expect((await h.service.describe(join(root, 'no-scrum'))).project.storage).toBeNull();
  });

  it('reads what a cleanup may remove, and that it must wait while a sprint runs', async () => {
    const root = await fixtureRoot();
    const history = [{ kind: 'stories' as const, id: '021', title: 'Quay', paths: ['docs/requirements/done/021-quay.md'], files: 1, bytes: 500, at: 5 }];
    const h = harness([root], { footprint: async () => ({ groups: [], files: 1, bytes: 500, history }) });
    await h.service.refresh();
    await h.service.whenMeasured();

    expect(await h.service.cleanupRead(join(root, 'idle'))).toEqual({ history, blocked: null });
    expect((await h.service.cleanupRead(join(root, 'building')))?.blocked).toMatch(/^Sprint S14 is running\./);
    // A release check that has ended holds nothing up; one that was started and not ended does.
    expect((await h.service.cleanupRead(join(root, 'releasing')))?.blocked).toBeNull();
    await writeFile(join(root, 'releasing', '.git', 'ai-scrum', 'trail.md'), '- 2026-11-17 11:03 · S09 · release-check · started\n');
    expect((await h.service.cleanupRead(join(root, 'releasing')))?.blocked).toBe('A release check is running. Clean up when it is done.');
    // No ai-scrum, or measuring turned off: there is nothing to plan.
    expect(await h.service.cleanupRead(join(root, 'no-scrum'))).toBeNull();
    expect(await harness([root]).service.cleanupRead(join(root, 'idle'))).toBeNull();
  });
});
