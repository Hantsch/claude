import { describe, expect, it } from 'vitest';
import type { ProjectScrumSummary, ScrumSprint } from '../../src/core/scrum/types.ts';
import {
  architectRow,
  backlogText,
  compactRow,
  focusLine,
  meter,
  nextRow,
  parseExpanded,
  PHASE_MAX_CHARS,
  phaseRow,
  releaseRow,
  rowChips,
  sprintHeadline,
  stepper,
  storyChips,
  techDebtRow,
  timeLeftText,
  trailLine,
} from '../../src/renderer/lib/projectCard.ts';

function sprint(over: Partial<ScrumSprint> = {}): ScrumSprint {
  return {
    id: 'S14',
    title: 'Login',
    phase: 'build',
    storiesDone: 2,
    storiesTotal: 4,
    stories: [
      { id: '024', title: 'a', isDone: true },
      { id: '025', title: 'b', isDone: true },
      { id: '026', title: 'c', isDone: false },
      { id: '027', title: 'd', isDone: false },
    ],
    progress: { done: 2, total: 4, unit: 'stories' },
    focus: { id: '026', title: 'Migration', stage: 'implement', step: 'D4 Migration', stepAt: '09:52:01', deliverablesDone: 3, deliverablesTotal: 5 },
    trailAt: 1_000_000,
    avgStoryMinutes: 4.4,
    minutesLeft: 8.6,
    lastTrail: '09:55 026 D4 done',
    ...over,
  };
}

function summary(over: Partial<ProjectScrumSummary> = {}): ProjectScrumSummary {
  return {
    projectPath: 'c:\\dev\\x',
    hasScrum: true,
    readAt: 0,
    error: null,
    version: '4.13.0',
    milestone: { id: 'M3', name: 'Login' },
    phase: '1 · The King moves in',
    milestonesDone: 4,
    milestonesTotal: 6,
    sprint: null,
    releasing: null,
    release: null,
    nextPlanned: null,
    sprintsDone: 3,
    techDebt: { count: 7, limit: 10, due: false },
    architect: { since: 14, every: 20, due: false, lastReview: '2026-10-12' },
    backlog: { open: 23, ready: 4, unplanned: 6 },
    updateHints: [],
    cards: [],
    closedCards: 0,
    intakeOpen: 0,
    attention: { stalled: false, stalledMinutes: 0, blocked: false, blockedStory: null, releaseNo: false, releaseMissed: false },
    bandLine: 'no sprint',
    ...over,
  };
}

describe('meter', () => {
  it('has no bar without a limit', () => {
    expect(meter(5, 0)).toBeNull();
  });

  it('is green below 80 %, amber from 80 %, red at the limit', () => {
    expect(meter(7, 10)).toMatchObject({ tone: 'ok', filled: 7, cells: 10 });
    expect(meter(8, 10)).toMatchObject({ tone: 'warn', filled: 8 });
    expect(meter(9, 10)).toMatchObject({ tone: 'warn' });
    expect(meter(10, 10)).toMatchObject({ tone: 'bad', filled: 10 });
  });

  it('clamps above the limit and lights one cell for a small value', () => {
    expect(meter(14, 10)).toMatchObject({ tone: 'bad', filled: 10, fraction: 1 });
    expect(meter(1, 40)?.filled).toBe(1);
    expect(meter(0, 10)?.filled).toBe(0);
  });
});

describe('idle rows', () => {
  it('phase names the milestones', () => {
    expect(phaseRow(summary()).text).toBe('1 · The King moves in · 4/6 milestones');
    expect(phaseRow(summary({ milestonesDone: 0, milestonesTotal: 1 })).text).toMatch(/0\/1 milestone$/);
    expect(phaseRow(summary({ phase: null }))).toEqual({ text: 'no roadmap', tone: 'dim' });
  });

  it('phase: a paragraph is cut at a word, keeps the milestones and carries the whole line', () => {
    const phase = `Cleanup sprints without a milestone: ${'S61 security debt (436, 437, 442), '.repeat(8)}done.`;
    const row = phaseRow(summary({ phase }));
    const [name, milestones] = row.text.split('… · ');
    expect(milestones).toBe('4/6 milestones');
    expect(name!.length).toBeLessThanOrEqual(PHASE_MAX_CHARS);
    expect(phase.startsWith(name!)).toBe(true);
    expect(phase[name!.length]).toMatch(/[\s,;:(]/);
    expect(row.full).toBe(phase);
    // A short phase is shown whole and needs no tooltip.
    expect(phaseRow(summary()).full).toBeUndefined();
  });

  it('release: yes, NO, UNVERIFIED, not tracked, running', () => {
    const release = (kind: 'yes' | 'NO' | 'UNVERIFIED' | 'not tracked', over = {}) =>
      summary({ release: { kind, verdict: `releasable: ${kind}`, step: 'release-check', isRunning: false, sprintId: null, endedAt: null, ...over } });
    expect(releaseRow(release('yes'))).toMatchObject({ text: '✓ yes', tone: 'ok' });
    expect(releaseRow(release('NO'))).toMatchObject({ text: '✗ NO', tone: 'bad', detail: 'releasable: NO' });
    expect(releaseRow(release('UNVERIFIED'))).toMatchObject({ text: 'UNVERIFIED', tone: 'warn' });
    expect(releaseRow(release('not tracked'))).toMatchObject({ text: 'not tracked', tone: 'dim' });
    expect(releaseRow(summary())).toMatchObject({ text: 'not tracked', tone: 'dim' });
    expect(releaseRow(release('NO', { isRunning: true, step: 'roadmap-check' }))).toMatchObject({
      text: 'checking · roadmap check',
      tone: 'info',
    });
  });

  it('tech debt: count / limit with a bar, or "N · no limit" without', () => {
    expect(techDebtRow(summary())).toMatchObject({ text: '7 / 10', due: false });
    expect(techDebtRow(summary({ techDebt: { count: 10, limit: 10, due: true } }))).toMatchObject({
      text: '10 / 10',
      due: true,
      meter: { tone: 'bad' },
    });
    expect(techDebtRow(summary({ techDebt: { count: 3, limit: 0, due: false } }))).toEqual({
      text: '3 · no limit',
      meter: null,
      due: false,
    });
  });

  it('architect: hidden at every 0, otherwise since / every with the last review', () => {
    expect(architectRow(summary({ architect: { since: 4, every: 0, due: false, lastReview: null } }))).toBeNull();
    expect(architectRow(summary())).toMatchObject({ text: '14 / 20', lastReview: 'last review 2026-10-12', meter: { tone: 'ok' } });
    expect(architectRow(summary({ architect: { since: 18, every: 20, due: false, lastReview: null } }))).toMatchObject({
      lastReview: 'never reviewed',
      meter: { tone: 'warn' },
    });
    expect(architectRow(summary({ architect: { since: 21, every: 20, due: true, lastReview: null } }))).toMatchObject({
      due: true,
      meter: { tone: 'bad' },
    });
  });

  it('backlog and next', () => {
    expect(backlogText(summary())).toBe('23 open · 4 ready · 6 unplanned');
    expect(nextRow(summary({ nextPlanned: { id: 'S10', storyCount: 5 } })).text).toBe('S10 planned · 5 stories');
    expect(nextRow(summary({ nextPlanned: { id: 'S10', storyCount: 1 } })).text).toBe('S10 planned · 1 story');
    expect(nextRow(summary())).toEqual({ text: 'none planned', tone: 'dim' });
  });
});

describe('running sprint', () => {
  it('stepper marks the current phase and the ones before it', () => {
    const states = (phase: Parameters<typeof stepper>[0]) => stepper(phase).map((s) => s.state);
    expect(stepper('build').map((s) => s.label)).toEqual(['Clarify', 'Refine', 'Build', 'Gate', 'Review', 'Release']);
    expect(states('build')).toEqual(['done', 'done', 'current', 'todo', 'todo', 'todo']);
    expect(states('clarify')).toEqual(['current', 'todo', 'todo', 'todo', 'todo', 'todo']);
    expect(states('release')).toEqual(['done', 'done', 'done', 'done', 'done', 'current']);
    expect(states('planned')).toEqual(Array(6).fill('todo'));
    expect(states('done')).toEqual(Array(6).fill('done'));
  });

  it('stories become chips: done, focus, todo', () => {
    expect(storyChips(sprint()).map((c) => [c.state, c.text])).toEqual([
      ['done', '✓ 024'],
      ['done', '✓ 025'],
      ['focus', '● 026'],
      ['todo', '027'],
    ]);
    expect(storyChips(sprint({ focus: null })).filter((c) => c.state === 'focus')).toHaveLength(0);
  });

  it('the focus line joins stage and step and carries the start time', () => {
    expect(focusLine(sprint())).toEqual({
      id: '026',
      title: 'Migration',
      stage: 'implementing · D4 Migration',
      blocked: false,
      since: 'since 09:52:01',
      deliverables: { done: 3, total: 5, meter: { cells: 5, filled: 3, fraction: 0.6, tone: 'ok' } },
    });
    expect(focusLine(sprint({ focus: { id: '026', title: 'M', stage: 'blocked', step: 'needs a decision', stepAt: null, deliverablesDone: 0, deliverablesTotal: 0 } }))).toMatchObject({
      stage: 'blocked · needs a decision',
      blocked: true,
      since: null,
    });
    expect(focusLine(sprint({ focus: null }))).toBeNull();
  });

  it('time left rounds and is absent before a story has finished', () => {
    expect(timeLeftText(sprint())).toBe('~9 min left at 4m/story');
    expect(timeLeftText(sprint({ minutesLeft: 80, avgStoryMinutes: 40 }))).toBe('~1h 20m left at 40m/story');
    expect(timeLeftText(sprint({ minutesLeft: null }))).toBeNull();
    expect(timeLeftText(sprint({ avgStoryMinutes: null }))).toBeNull();
  });

  it('the trail line has a relative age and takes the stalled flag over', () => {
    const at = 1_000_000;
    expect(trailLine(sprint(), false, at + 4 * 60_000)).toEqual({ text: '09:55 026 D4 done', age: '4m ago', stalled: false });
    expect(trailLine(sprint(), true, at + 18 * 60_000)).toMatchObject({ age: '18m ago', stalled: true });
    expect(trailLine(sprint({ trailAt: null }), false, at)?.age).toBeNull();
    expect(trailLine(sprint({ lastTrail: null }), false, at)).toBeNull();
    // A clock that is behind the file's mtime never yields a negative age.
    expect(trailLine(sprint(), false, at - 60_000)?.age).toBe('just now');
  });

  it('headline counts refined stories during refine', () => {
    expect(sprintHeadline(sprint())).toBe('S14 Build · 2/4 stories');
    expect(sprintHeadline(sprint({ phase: 'refine', progress: { done: 2, total: 6, unit: 'refined' } }))).toBe('S14 Refine · 2/6 refined');
  });
});

describe('phase row with a phase name that is only a table rule', () => {
  it('shows the milestone count alone', async () => {
    const { phaseRow } = await import('../../src/renderer/lib/projectCard.ts');
    const row = phaseRow({ phase: '---', milestonesDone: 6, milestonesTotal: 7 } as never);
    expect(row.text).toBe('6/7 milestones');
  });
});

describe('compact row', () => {
  it('a project without ai-scrum state has only a dim placeholder', () => {
    expect(compactRow(null, 0)).toMatchObject({
      sprint: { text: 'no ai-scrum', tone: 'dim' },
      percent: null,
      title: null,
      chips: [],
      age: null,
    });
  });

  it('a running sprint gives headline, percent, title and trail age', () => {
    const row = compactRow(summary({ sprint: sprint() }), 1_000_000 + 4 * 60_000);
    expect(row.sprint).toEqual({ text: 'S14 Build · 2/4 stories', tone: null, title: null });
    expect(row.percent).toBe(50);
    expect(row.title).toBe('Login');
    expect(row.age).toBe('4m ago');
  });

  it('without a sprint it falls back to the milestone and says "no sprint"', () => {
    const row = compactRow(summary(), 0);
    expect(row.sprint).toMatchObject({ text: 'no sprint', tone: 'dim' });
    expect(row.title).toBe('M3 Login');
    expect(row.percent).toBeNull();
  });

  it('names the next planned sprint when none runs', () => {
    const row = compactRow(summary({ nextPlanned: { id: 'S15', storyCount: 5 } }), 0);
    expect(row.sprint).toMatchObject({ text: 'no sprint · next S15', tone: 'dim', title: 'S15 planned · 5 stories' });
  });

  it('a phase-4 release without a sprint reads as a release', () => {
    const row = compactRow(summary({ releasing: { id: 'S13', title: 'Ship it', step: 'release-check' } }), 0);
    expect(row.sprint).toMatchObject({ text: 'S13 Release', tone: 'info' });
    expect(row.title).toBe('Ship it');
  });
});

describe('row chips', () => {
  const idle = summary({
    techDebt: { count: 0, limit: 10, due: false },
    architect: { since: 0, every: 20, due: false, lastReview: null },
  });

  it('has no chip while release, debt and architect say nothing', () => {
    expect(rowChips(idle)).toEqual([]);
  });

  it('shows the debt from the first item and reds it at the limit; amber stays out of it', () => {
    expect(rowChips(summary({ ...idle, techDebt: { count: 9, limit: 10, due: false } }))).toMatchObject([
      { key: 'debt', text: '9 / 10', tone: null },
    ]);
    expect(rowChips(summary({ ...idle, techDebt: { count: 19, limit: 10, due: true } }))).toMatchObject([
      { key: 'debt', text: '19 / 10', tone: 'bad' },
    ]);
  });

  it('shows the architect cadence once stories have come since the review, red when due', () => {
    expect(rowChips(summary({ ...idle, architect: { since: 3, every: 20, due: false, lastReview: '2026-10-12' } }))).toMatchObject([
      { key: 'architect', text: '3 / 20', tone: null },
    ]);
    expect(rowChips(summary({ ...idle, architect: { since: 20, every: 20, due: true, lastReview: null } }))[0]?.tone).toBe('bad');
    expect(rowChips(summary({ ...idle, architect: { since: 3, every: 0, due: false, lastReview: null } }))).toEqual([]);
  });

  it('carries the release verdict without its glyph and the verdict text as the tooltip', () => {
    const release = { kind: 'NO' as const, verdict: 'releasable: NO — lint', step: 'release-check', isRunning: false, sprintId: null, endedAt: null };
    expect(rowChips(summary({ ...idle, release }))).toEqual([
      { key: 'release', label: 'Release', text: 'NO', tone: 'bad', title: 'releasable: NO — lint' },
    ]);
    expect(rowChips(summary({ ...idle, release: { ...release, kind: 'yes' } }))[0]).toMatchObject({ text: 'yes', tone: 'ok' });
    expect(rowChips(summary({ ...idle, release: { ...release, kind: 'UNVERIFIED' } }))[0]).toMatchObject({ tone: 'warn' });
    expect(rowChips(summary({ ...idle, release: { ...release, isRunning: true, step: 'roadmap-check' } }))[0]).toMatchObject({
      text: 'checking · roadmap check',
      tone: 'info',
    });
  });
});

describe('deliverables bar', () => {
  it('scales the deliverables bar past ten and leaves it out without deliverables', () => {
    const many = focusLine(sprint({ focus: { ...sprint().focus!, deliverablesDone: 6, deliverablesTotal: 12 } }));
    expect(many?.deliverables?.meter).toMatchObject({ cells: 10, filled: 5, tone: 'ok' });
    const none = focusLine(sprint({ focus: { ...sprint().focus!, deliverablesDone: 0, deliverablesTotal: 0 } }));
    expect(none?.deliverables).toBeNull();
  });
});

describe('parseExpanded', () => {
  it('reads a stored list of keys and treats anything else as none', () => {
    expect([...parseExpanded('["a","b"]')]).toEqual(['a', 'b']);
    expect(parseExpanded(null).size).toBe(0);
    expect(parseExpanded('not json').size).toBe(0);
    expect(parseExpanded('{"a":1}').size).toBe(0);
    expect([...parseExpanded('["a",1,null]')]).toEqual(['a']);
  });
});
