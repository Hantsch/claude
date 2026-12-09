/**
 * The cleanup (CONCEPT §14): the second and last thing the app changes in a project. These
 * tests pin what it may take - only what the parser named as history in the read made for the
 * call, only inside the project, only into the bin - and when it refuses.
 */

import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ shell: { trashItem: vi.fn(async () => undefined) } }));

import type { CleanupRead } from '../../src/core/repository/service.ts';
import { cleanupBlocker, selectCleanup } from '../../src/core/repository/story.ts';
import type { FootprintItem } from '../../src/core/scrum/parser.ts';
import { binBlocker, binName, cleanupPlan, removeHistory, toCleanupRequest } from '../../src/main/cleanup.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1000 * DAY;
const PROJECT = join('C:', 'dev', 'shop');

const item = (kind: FootprintItem['kind'], id: string, paths: string[], ageDays: number, bytes = 100): FootprintItem => ({
  kind,
  id,
  title: `title ${id}`,
  paths,
  files: paths.length,
  bytes,
  at: NOW - ageDays * DAY,
});

const HISTORY: FootprintItem[] = [
  item('stories', '040', ['docs/requirements/done/040-export.md'], 120, 20_000),
  item('stories', '041', ['docs/requirements/done/041-import.md'], 3, 15_000),
  item('sprints', 'S09', ['docs/sprints/done/S09/progress.md', 'docs/sprints/done/S09/logs'], 90, 400_000),
  item('cards', 'A001', ['docs/asks/done/A001-first.md'], 200, 900),
];

const read = (over: Partial<CleanupRead> = {}): CleanupRead => ({ history: HISTORY, blocked: null, ...over });
const context = { projectPath: PROJECT, isWorking: false, now: NOW };

describe('what the renderer may ask for', () => {
  it('accepts known kinds and an offered age, nothing else', () => {
    expect(toCleanupRequest({ kinds: ['sprints', 'stories'], olderThanDays: 90 })).toEqual({ kinds: ['stories', 'sprints'], olderThanDays: 90 });
    expect(toCleanupRequest({ kinds: ['stories', 'code', '../x'], olderThanDays: 0 })).toEqual({ kinds: ['stories'], olderThanDays: 0 });
    for (const raw of [
      null,
      'stories',
      { kinds: [], olderThanDays: 30 },
      { kinds: ['code'], olderThanDays: 30 },
      { kinds: ['stories'], olderThanDays: 7 },
      { kinds: ['stories'], olderThanDays: '30' },
      { kinds: 'stories', olderThanDays: 30 },
      { kinds: ['stories'], paths: ['C:/'] },
    ]) {
      expect(toCleanupRequest(raw), JSON.stringify(raw)).toBeNull();
    }
  });

  it('selects by kind and by age', () => {
    expect(selectCleanup(HISTORY, { kinds: ['stories', 'sprints'], olderThanDays: 30 }, NOW).map((entry) => entry.id)).toEqual(['040', 'S09']);
    expect(selectCleanup(HISTORY, { kinds: ['stories'], olderThanDays: 0 }, NOW).map((entry) => entry.id)).toEqual(['040', '041']);
    expect(selectCleanup(HISTORY, { kinds: ['prototypes'], olderThanDays: 0 }, NOW)).toEqual([]);
  });
});

describe('when a cleanup waits', () => {
  it('waits for a running sprint and a running release check', () => {
    const snapshot = (sprints: { id: string; status: string }[], releasing: unknown = null, release: unknown = null) =>
      ({ sprints, releasing, release }) as never;
    expect(cleanupBlocker(snapshot([{ id: 'S10', status: 'planned' }]))).toBeNull();
    expect(cleanupBlocker(snapshot([{ id: 'S14', status: 'in-progress' }]))).toBe('Sprint S14 is running. Clean up when it is done.');
    expect(cleanupBlocker(snapshot([], { id: 'S13' }))).toBe('A release check is running. Clean up when it is done.');
    expect(cleanupBlocker(snapshot([], null, { isRunning: true }))).toBe('A release check is running. Clean up when it is done.');
    expect(cleanupBlocker(snapshot([], null, { isRunning: false }))).toBeNull();
  });

  it('has no bin on a network or WSL path, and names the bin of the platform', () => {
    expect(binName('win32')).toBe('Recycle Bin');
    expect(binName('darwin')).toBe('Trash');
    expect(binBlocker('C:\\dev\\shop', 'win32')).toBeNull();
    expect(binBlocker('/Users/me/dev/shop', 'darwin')).toBeNull();
    expect(binBlocker('\\\\wsl.localhost\\Ubuntu\\home\\me\\shop', 'win32')).toMatch(/no Recycle Bin/);
    expect(binBlocker('//server/share/shop', 'darwin')).toMatch(/no Trash/);
  });

  it('shows the plan without a path, and why nothing can go', () => {
    const plan = cleanupPlan(read(), context);
    expect(plan.blocked).toBeNull();
    expect(plan.items).toHaveLength(4);
    expect(plan.items[2]).toEqual({ kind: 'sprints', id: 'S09', title: 'title S09', files: 2, bytes: 400_000, at: NOW - 90 * DAY });
    expect(JSON.stringify(plan)).not.toContain('docs/');

    expect(cleanupPlan(read({ blocked: 'Sprint S14 is running. Clean up when it is done.' }), context).blocked).toMatch(/Sprint S14/);
    expect(cleanupPlan(read(), { ...context, isWorking: true }).blocked).toBe('A session is working in this project. Clean up when it is idle.');
    expect(cleanupPlan(read(), { ...context, projectPath: '\\\\wsl.localhost\\Ubuntu\\shop' }).blocked).toMatch(/network or WSL/);
  });
});

describe('moving history to the bin', () => {
  const binned = (): { files: string[]; toBin: (file: string) => Promise<void> } => {
    const files: string[] = [];
    return { files, toBin: async (file) => void files.push(file) };
  };

  it('moves exactly the chosen items, each path resolved inside the project', async () => {
    const bin = binned();
    const result = await removeHistory(read(), { kinds: ['stories', 'sprints'], olderThanDays: 30 }, context, bin.toBin);
    expect(bin.files).toEqual([
      join(PROJECT, 'docs', 'requirements', 'done', '040-export.md'),
      join(PROJECT, 'docs', 'sprints', 'done', 'S09', 'progress.md'),
      join(PROJECT, 'docs', 'sprints', 'done', 'S09', 'logs'),
    ]);
    expect(result).toMatchObject({ ok: true, removed: 2, bytes: 420_000 });
    expect(result.message).toMatch(/^2 items moved to the (Recycle Bin|Trash)\. Commit the deletion in the project to keep it\.$/);
  });

  it('moves nothing while something runs, and says why', async () => {
    for (const [over, ctx] of [
      [{ blocked: 'Sprint S14 is running. Clean up when it is done.' }, context],
      [{}, { ...context, isWorking: true }],
      [{}, { ...context, projectPath: '\\\\server\\share\\shop' }],
    ] as const) {
      const bin = binned();
      const result = await removeHistory(read(over), { kinds: ['stories'], olderThanDays: 0 }, ctx, bin.toBin);
      expect(bin.files).toEqual([]);
      expect(result).toMatchObject({ ok: false, removed: 0, bytes: 0 });
    }
  });

  it('refuses an item whose path leaves the project, whole, and goes on with the rest', async () => {
    const bin = binned();
    const history = [
      item('stories', '050', ['docs/requirements/done/050-ok.md'], 100, 10),
      item('sprints', 'S01', ['docs/sprints/done/S01/progress.md', '../other/secret.md'], 100, 20),
      item('cards', 'A009', ['C:\\Windows\\win.ini'], 100, 30),
    ];
    const result = await removeHistory(read({ history }), { kinds: ['stories', 'sprints', 'cards'], olderThanDays: 0 }, context, bin.toBin);
    // Not even the good half of S01 went: an item goes whole or not at all.
    expect(bin.files).toEqual([join(PROJECT, 'docs', 'requirements', 'done', '050-ok.md')]);
    expect(result).toMatchObject({ ok: true, removed: 1, bytes: 10 });
    expect(result.message).toMatch(/1 item moved to the .*; 2 could not be moved \(S01, A009\)\./);
  });

  it('reports a bin that fails, and says so when nothing was chosen', async () => {
    const failing = await removeHistory(read(), { kinds: ['stories'], olderThanDays: 0 }, context, async () => {
      throw new Error('bin is full');
    });
    expect(failing).toMatchObject({ ok: false, removed: 0, bytes: 0 });
    expect(failing.message).toMatch(/0 items moved to the .*; 2 could not be moved \(040, 041\)\./);

    const bin = binned();
    expect(await removeHistory(read(), { kinds: ['prototypes'], olderThanDays: 0 }, context, bin.toBin)).toEqual({
      ok: true,
      message: 'Nothing to clean up.',
      removed: 0,
      bytes: 0,
    });
    expect(bin.files).toEqual([]);
  });
});
