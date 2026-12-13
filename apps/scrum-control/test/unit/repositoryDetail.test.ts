import { describe, expect, it } from 'vitest';
import { projectDetail } from '../../src/core/repository/detail.ts';
import { summarize } from '../../src/core/scrum/summarize.ts';
import { scan } from '../../src/core/scrum/parser.ts';
import type { Snapshot, Sprint, Story } from '../../src/core/scrum/parser.ts';
import { createFsReader } from '../../src/core/scrum/reader.ts';
import { scrumProject } from '../fixtures/scrum/project.ts';

async function read(fixture: string): Promise<Snapshot> {
  const root = await scrumProject(fixture);
  return scan(createFsReader(null), root, Date.now());
}

const story = (id: string, status = 'ready'): Story => ({
  id,
  title: `Story ${id}`,
  status,
  kind: 'feature',
  deliverablesDone: 1,
  deliverablesTotal: 3,
  requirement: [],
  criteria: [],
});

const sprint = (id: string, status: string, ids: [string, boolean][]): Sprint => ({
  id,
  title: `Sprint ${id}`,
  status,
  milestone: 'M1 First',
  stories: ids.map(([sid, isDone]) => ({ id: sid, title: `Story ${sid}`, isDone })),
  lastTrail: null,
  flow: { phase: 'planned', refineIds: [], focus: null, stage: null, step: null, stepAt: null, storyMinutes: {} },
  trailAt: null,
});

/** The real fixtures give the shape; the hand-built snapshot is the real one with parts replaced. */
async function withParts(parts: Partial<Snapshot>): Promise<Snapshot> {
  return { ...(await read('idle')), ...parts };
}

describe('projectDetail on the fixture projects', () => {
  it('a building project: the running sprint, its stories and the milestones', async () => {
    const snap = await read('building');
    const detail = projectDetail(snap);
    expect(detail.milestones.map((m) => m.id)).toEqual(snap.milestones.map((m) => m.id));
    expect(detail.milestones.filter((m) => m.state === 'current')).toHaveLength(1);
    const running = detail.sprints.filter((s) => s.state === 'running');
    expect(running).toHaveLength(1);
    expect(running[0]!.id).toBe('S14');
    expect(running[0]!.storiesTotal).toBe(running[0]!.stories.length);
    expect(running[0]!.storiesDone).toBe(running[0]!.stories.filter((s) => s.isDone).length);
    expect(detail.sprintsDone).toBe(snap.doneSprints);
    expect(detail.storiesDone).toBe(snap.doneStories);
    expect(detail.stage).toEqual({ name: snap.stage.name, isDefault: snap.stage.isDefault });
    expect(detail.phase).toBe(snap.phase);
    for (const s of detail.stories) {
      const owner = detail.sprints.find((sp) => sp.stories.some((x) => x.id === s.id));
      expect(s.sprintId).toBe(owner?.id ?? null);
      expect(s.sprintState).toBe(owner?.state ?? null);
    }
  });

  it('an idle project: a planned sprint and unassigned open stories', async () => {
    const snap = await read('idle');
    const detail = projectDetail(snap);
    expect(detail.sprints.every((s) => s.state === 'planned')).toBe(true);
    expect(detail.stories.length).toBe(snap.stories.filter((s) => s.status !== 'done').length);
    expect(detail.milestones.filter((m) => m.state === 'current').length).toBeLessThanOrEqual(1);
  });

  it('a releasing project reads through the same function', async () => {
    const detail = projectDetail(await read('releasing'));
    expect(detail.milestones.length).toBeGreaterThan(0);
  });

  it('copies its arrays, so the snapshot is not shared with what crosses IPC', async () => {
    const snap = await read('idle');
    const detail = projectDetail(snap);
    expect(detail.openTopics).not.toBe(snap.openTopics);
    if (snap.milestones[0]) expect(detail.milestones[0]!.sprints).not.toBe(snap.milestones[0].sprints);
  });
});

describe('projectDetail on hand-built snapshots', () => {
  it('names the milestone states: done, current, planned', async () => {
    const snap = await withParts({
      sprints: [],
      milestones: [
        { id: 'M1', name: 'One', status: 'done', sprints: ['S1'], note: '' },
        { id: 'M2', name: 'Two', status: 'in-progress', sprints: ['S2'], note: 'n' },
        { id: 'M3', name: 'Three', status: 'planned', sprints: [], note: '' },
      ],
    });
    expect(projectDetail(snap).milestones.map((m) => [m.id, m.state])).toEqual([
      ['M1', 'done'],
      ['M2', 'current'],
      ['M3', 'planned'],
    ]);
  });

  it('the current milestone is the first one not done when nothing runs', async () => {
    const snap = await withParts({
      sprints: [],
      milestones: [
        { id: 'M1', name: 'One', status: 'done', sprints: [], note: '' },
        { id: 'M2', name: 'Two', status: 'planned', sprints: [], note: '' },
        { id: 'M3', name: 'Three', status: 'planned', sprints: [], note: '' },
      ],
    });
    expect(projectDetail(snap).milestones.map((m) => m.state)).toEqual(['done', 'current', 'planned']);
  });

  it('names the sprint states: running, done, planned', async () => {
    const snap = await withParts({
      sprints: [
        sprint('S1', 'in-progress', [['001', true], ['002', false]]),
        sprint('S2', 'done', [['003', true]]),
        sprint('S3', 'planned', []),
      ],
    });
    const out = projectDetail(snap).sprints;
    expect(out.map((s) => [s.id, s.state])).toEqual([
      ['S1', 'running'],
      ['S2', 'done'],
      ['S3', 'planned'],
    ]);
    expect(out[0]).toMatchObject({ storiesDone: 1, storiesTotal: 2 });
    expect(out[2]).toMatchObject({ storiesDone: 0, storiesTotal: 0 });
  });

  it('an unassigned story has no sprint', async () => {
    const snap = await withParts({ sprints: [sprint('S1', 'planned', [['001', false]])], stories: [story('001'), story('002')] });
    expect(projectDetail(snap).stories.map((s) => [s.id, s.sprintId, s.sprintState])).toEqual([
      ['001', 'S1', 'planned'],
      ['002', null, null],
    ]);
  });

  it('a story listed by two sprints belongs to the one that is not done', async () => {
    const snap = await withParts({
      sprints: [
        sprint('S1', 'done', [['001', false]]),
        sprint('S2', 'in-progress', [['001', false]]),
        sprint('S3', 'planned', [['002', false]]),
        sprint('S4', 'in-progress', [['002', false]]),
      ],
      stories: [story('001'), story('002')],
    });
    expect(projectDetail(snap).stories.map((s) => [s.id, s.sprintId, s.sprintState])).toEqual([
      ['001', 'S2', 'running'],
      ['002', 'S3', 'planned'],
    ]);
  });

  it('a story only a done sprint lists points at that sprint', async () => {
    const snap = await withParts({ sprints: [sprint('S1', 'done', [['001', false]])], stories: [story('001')] });
    expect(projectDetail(snap).stories[0]).toMatchObject({ sprintId: 'S1', sprintState: 'done' });
  });

  it('carries story fields, counts and open topics', async () => {
    const snap = await withParts({
      sprints: [],
      stories: [{ ...story('007', 'in-progress'), kind: 'debt' }, story('008', 'done')],
      doneStories: 12,
      doneSprints: 4,
      openTopics: ['a', 'b'],
      phase: 'Build',
    });
    const detail = projectDetail(snap);
    expect(detail.stories).toEqual([
      {
        id: '007',
        title: 'Story 007',
        status: 'in-progress',
        kind: 'debt',
        deliverablesDone: 1,
        deliverablesTotal: 3,
        sprintId: null,
        sprintState: null,
      },
    ]);
    expect(detail).toMatchObject({ storiesDone: 12, sprintsDone: 4, openTopics: ['a', 'b'], phase: 'Build' });
  });

  it('shows each taken idea with its stories, their state and sprint, and how many are done and released', async () => {
    const st = (id: string, status: string, sprint: string | null, doneOn: string | null) => ({ id, title: `Story ${id}`, status, sprint, doneOn });
    const item = (id: string, status: 'open' | 'taken' | 'dropped', stories: ReturnType<typeof st>[] = []) => ({
      id,
      path: `docs/intake/${id}.md`,
      title: `Idea ${id}`,
      status,
      source: 'Kingdom, the King',
      created: '2026-12-10',
      story: null,
      storyIds: stories.map((s) => s.id),
      stories,
      rank: null,
      column: 'bereit' as const,
      text: 'secret text of the idea',
    });
    const snap = await withParts({
      lastRelease: { version: '0.22.0', date: '2026-12-09' },
      intake: [
        item('a', 'open'),
        item('b', 'taken', [st('620', 'done', 'S90', '2026-12-08'), st('621', 'done', 'S91', '2026-12-09')]),
        item('c', 'taken', [st('630', 'done', 'S92', '2026-12-10'), st('631', 'ready', null, null)]),
        item('d', 'dropped'),
        { ...item('e', 'open'), created: null },
      ],
    });
    const detail = projectDetail(snap);
    expect(detail.intake.map((i) => [i.id, i.status, i.releasedIn])).toEqual([
      ['a', 'open', null],
      ['b', 'taken', '0.22.0'],
      ['c', 'taken', null],
      ['e', 'open', null],
    ]);
    expect(detail.intake[2]!.stories).toEqual([
      { id: '630', title: 'Story 630', status: 'done', sprint: 'S92', released: false },
      { id: '631', title: 'Story 631', status: 'ready', sprint: null, released: false },
    ]);
    expect(detail.intake[1]!.stories.every((s) => s.released)).toBe(true);
    expect(JSON.stringify(detail.intake)).not.toContain('secret text');
    expect(summarize(snap, { now: 0, hasWorkingSession: false }).intakeOpen).toBe(2);
  });
});
