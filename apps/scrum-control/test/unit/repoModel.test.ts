import { describe, expect, it } from 'vitest';
import type { ProjectView } from '../../src/core/projects/types.ts';
import type { RepoProject } from '../../src/core/repository/types.ts';
import type { ScrumCard } from '../../src/core/scrum/types.ts';
import {
  ELSEWHERE,
  HUB_FILTERS,
  HUB_SORTS,
  attentionNotes,
  filterCounts,
  filterProjects,
  filterStories,
  groupProjects,
  hubProjects,
  hubSubtitle,
  lastWorkedText,
  liveText,
  matchesSearch,
  nextLine,
  progressOf,
  projectFingerprint,
  recencyGroup,
  sprintTone,
  statTiles,
  storyCounts,
  storyTone,
  upcomingSprints,
  waitingCards,
  type HubProject,
} from '../../src/renderer/lib/repoModel.ts';
import { sessionIn, scrumSummary, sprint } from '../fixtures/projects.ts';

/** Noon on 2026-12-07, local time. */
const NOW = new Date(2026, 11, 7, 12, 0, 0).getTime();

function card(over: Partial<ScrumCard> = {}): ScrumCard {
  return {
    id: 'A001',
    path: 'docs/asks/A001-x.md',
    kind: 'decide',
    status: 'open',
    title: 'Which format?',
    story: null,
    storyTitle: null,
    sprint: null,
    holds: null,
    assumed: null,
    created: '2026-12-05',
    context: [],
    options: [],
    steps: [],
    expect: null,
    evidence: [],
    answer: null,
    ...over,
  };
}

function repoProject(name: string, over: Partial<RepoProject> = {}): RepoProject {
  const path = `c:\\dev\\${name}`;
  return {
    key: `c:/dev/${name.toLowerCase()}`,
    path,
    name,
    root: 'c:\\dev',
    group: '',
    hasGit: true,
    branch: 'main',
    hasScrum: false,
    scrum: null,
    storage: null,
    error: null,
    ...over,
  };
}

function active(name: string, over: Partial<ProjectView> = {}): ProjectView {
  const path = `c:\\dev\\${name}`;
  return {
    key: `c:/dev/${name.toLowerCase()}`,
    path,
    name,
    section: 'other',
    hasWindow: true,
    windowPid: 1,
    hosts: ['windows'],
    sessions: [],
    statusCounts: [],
    worstStatus: null,
    scrum: null,
    needsAttention: false,
    attentionReasons: [],
    ...over,
  };
}

const scrumRepo = (name: string, over: Parameters<typeof scrumSummary>[1] = {}, rest: Partial<RepoProject> = {}): RepoProject =>
  repoProject(name, { hasScrum: true, scrum: scrumSummary(`c:\\dev\\${name}`, over), ...rest });

const one = (list: HubProject[], name: string): HubProject => {
  const found = list.find((project) => project.name === name);
  if (found === undefined) throw new Error(`no ${name}`);
  return found;
};

describe('hubProjects', () => {
  it('joins a repository project with its active counterpart, and the active scrum state wins', () => {
    const repo = [scrumRepo('alpha', { bandLine: 'old' })];
    const view = active('alpha', { scrum: scrumSummary('c:\\dev\\alpha', { bandLine: 'fresh' }), section: 'scrum' });
    const list = hubProjects([view], repo);
    expect(list).toHaveLength(1);
    expect(list[0]?.scrum?.bandLine).toBe('fresh');
    expect(list[0]?.isActive).toBe(true);
    expect(list[0]?.active).toBe(view);
    expect(list[0]?.elsewhere).toBe(false);
  });

  it('lists an active project that is in no repository folder under "Open elsewhere"', () => {
    const list = hubProjects([active('loose')], [repoProject('alpha')]);
    expect(list.map((p) => p.name)).toEqual(['alpha', 'loose']);
    expect(one(list, 'loose')).toMatchObject({ group: ELSEWHERE, elsewhere: true, isActive: true });
    expect(one(list, 'alpha')).toMatchObject({ isActive: false, active: null });
  });

  it('labels an ungrouped project with its root folder name, a grouped one with its group', () => {
    const list = hubProjects(
      [],
      [
        repoProject('a', { root: 'c:\\dev\\Hantsch' }),
        repoProject('b', { root: 'c:\\dev\\Hantsch', group: 'tools' }),
        repoProject('c', { root: 'd:\\work\\Client' }),
      ],
    );
    expect(list.map((p) => p.group)).toEqual(['Hantsch', 'tools', 'Client']);
  });

  it('uses the full root path when two roots share a folder name', () => {
    const list = hubProjects([], [repoProject('a', { root: 'c:\\one\\dev' }), repoProject('b', { root: 'd:\\two\\dev' })]);
    expect(list.map((p) => p.group)).toEqual(['c:\\one\\dev', 'd:\\two\\dev']);
  });

  it('counts sessions, working sessions and the WSL flag', () => {
    const path = 'c:\\dev\\alpha';
    const view = active('alpha', {
      hosts: ['windows', 'wsl:Ubuntu'],
      sessions: [sessionIn(path, 'working'), sessionIn(path, 'done')],
    });
    expect(hubProjects([view], [repoProject('alpha')])[0]).toMatchObject({
      sessionCount: 2,
      workingSessions: 1,
      isWsl: true,
      hasWindow: true,
    });
    expect(hubProjects([], [repoProject('w', { path: '\\\\wsl.localhost\\Ubuntu\\home\\w' })])[0]?.isWsl).toBe(true);
  });

  it('counts open cards and those that hold work; a snoozed card counts as neither', () => {
    const cards = [
      card({ id: 'A001', holds: 'the story' }),
      card({ id: 'A002' }),
      card({ id: 'A003', holds: 'x' }),
      card({ id: 'A004', status: 'answered', holds: 'y' }),
    ];
    const repo = [scrumRepo('alpha', { cards })];
    const later = { 'c:/dev/alpha#A003': NOW + 60_000 };
    expect(hubProjects([], repo, {}, NOW)[0]?.cards).toEqual({ open: 3, holding: 2 });
    expect(hubProjects([], repo, later, NOW)[0]?.cards).toEqual({ open: 2, holding: 1 });
    expect(hubProjects([], repo, { 'c:/dev/alpha#A003': NOW - 1 }, NOW)[0]?.cards).toEqual({ open: 3, holding: 2 });
  });

  it('needs me: a holding card, the active project flag, or a scrum attention flag', () => {
    const holding = scrumRepo('holding', { cards: [card({ holds: 'x' })] });
    const snoozed = scrumRepo('snoozed', { cards: [card({ holds: 'x' })] });
    const plainCard = scrumRepo('plain', { cards: [card()] });
    const stalled = scrumRepo('stalled', {
      attention: { stalled: true, stalledMinutes: 20, blocked: false, blockedStory: null, releaseNo: false, releaseMissed: false },
    });
    const flagged = repoProject('flagged');
    const list = hubProjects(
      [active('flagged', { needsAttention: true })],
      [holding, snoozed, plainCard, stalled, flagged],
      { 'c:/dev/snoozed#A001': NOW + 1000 },
      NOW,
    );
    const needs = list.filter((p) => p.needsMe).map((p) => p.name);
    expect(needs.sort()).toEqual(['flagged', 'holding', 'stalled']);
  });

  it('running: a sprint, a releasing sprint or a release check in progress', () => {
    const list = hubProjects(
      [],
      [
        scrumRepo('sprinting', { sprint: sprint() }),
        scrumRepo('releasing', { releasing: { id: 'S13', title: 't', step: null } }),
        scrumRepo('checking', { release: { kind: null, verdict: null, step: 'release-check', isRunning: true, sprintId: null, endedAt: null } }),
        scrumRepo('idle'),
      ],
    );
    expect(list.filter((p) => p.isRunning).map((p) => p.name)).toEqual(['sprinting', 'releasing', 'checking']);
  });

  it('story counts come from the backlog, the milestone from the roadmap', () => {
    const list = hubProjects(
      [],
      [scrumRepo('alpha', { backlog: { open: 18, ready: 6, unplanned: 12 }, milestone: { id: 'M2', name: 'Payments' } })],
    );
    expect(list[0]).toMatchObject({ stories: { open: 18, unassigned: 12 }, milestone: 'M2 Payments' });
  });

  it('collapses a duplicate key and takes the branch of a loose project from its session', () => {
    const list = hubProjects([active('loose', { sessions: [sessionIn('c:\\dev\\loose', 'working')] })], [repoProject('a'), repoProject('a')]);
    expect(list.map((p) => p.name)).toEqual(['a', 'loose']);
    expect(one(list, 'loose').branch).toBe('main');
  });
});

describe('progressOf', () => {
  it('prefers the running sprint, then the milestones, else null', () => {
    expect(progressOf(scrumSummary('p', { sprint: sprint() }))).toEqual({ done: 4, total: 12, label: 'S14 4/12 stories' });
    expect(progressOf(scrumSummary('p', { milestonesDone: 3, milestonesTotal: 10 }))).toEqual({
      done: 3,
      total: 10,
      label: '3/10 milestones',
    });
    expect(progressOf(scrumSummary('p', { milestonesDone: 0, milestonesTotal: 1 }))?.label).toBe('0/1 milestone');
    expect(progressOf(scrumSummary('p'))).toBeNull();
    expect(progressOf(null)).toBeNull();
  });
});

describe('filter and search', () => {
  const list = hubProjects(
    [active('beta', { sessions: [sessionIn('c:\\dev\\beta', 'working')] })],
    [
      scrumRepo('alpha', { sprint: sprint({ title: 'Login flow' }), milestone: { id: 'M3', name: 'Checkout' } }),
      repoProject('beta', { branch: 'feat/search' }),
      scrumRepo('gamma', { cards: [card({ holds: 'x' })] }),
      repoProject('delta', { group: 'tools' }),
    ],
    {},
    NOW,
  );

  it('filters by the five filters', () => {
    const names = (filter: Parameters<typeof filterProjects>[1]): string[] => filterProjects(list, filter, '').map((p) => p.name);
    expect(names('all')).toEqual(['alpha', 'beta', 'gamma', 'delta']);
    expect(names('scrum')).toEqual(['alpha', 'gamma']);
    expect(names('needs-me')).toEqual(['gamma']);
    expect(names('running')).toEqual(['alpha']);
    expect(names('open')).toEqual(['beta']);
  });

  it('searches name, group, branch, milestone and sprint title, case-insensitively, every word must match', () => {
    const find = (q: string): string[] => list.filter((p) => matchesSearch(p, q)).map((p) => p.name);
    expect(find('ALP')).toEqual(['alpha']);
    expect(find('tools')).toEqual(['delta']);
    expect(find('feat/search')).toEqual(['beta']);
    expect(find('checkout')).toEqual(['alpha']);
    expect(find('login')).toEqual(['alpha']);
    expect(find('login checkout')).toEqual(['alpha']);
    expect(find('login nothing')).toEqual([]);
    expect(find('   ')).toHaveLength(4);
  });

  it('counts each filter for the current search', () => {
    expect(filterCounts(list, '')).toEqual({ all: 4, favourites: 0, scrum: 2, 'needs-me': 1, running: 1, open: 1 });
    expect(filterCounts(list, 'alp')).toEqual({ all: 1, favourites: 0, scrum: 1, 'needs-me': 0, running: 1, open: 0 });
  });
});

describe('groupProjects', () => {
  it('orders groups by label with "Open elsewhere" last, and projects by needs me, active, name', () => {
    const list = hubProjects(
      [active('loose'), active('mid')],
      [
        repoProject('zed', { group: 'b' }),
        repoProject('mid', { group: 'b' }),
        scrumRepo('alpha', { cards: [card({ holds: 'x' })] }, { group: 'b' }),
        repoProject('first', { group: 'a' }),
        repoProject('Beta', { group: 'b' }),
      ],
      {},
      NOW,
    );
    const groups = groupProjects(list);
    expect(groups.map((g) => g.label)).toEqual(['a', 'b', ELSEWHERE]);
    expect(groups[1]?.projects.map((p) => p.name)).toEqual(['alpha', 'mid', 'Beta', 'zed']);
    expect(groups[1]?.needsMe).toBe(1);
  });
});

describe('favourites and last activity', () => {
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  const repo = [repoProject('alpha'), repoProject('beta'), repoProject('gamma'), repoProject('delta'), repoProject('epsilon')];
  const lastActivity = new Map([
    ['c:/dev/alpha', NOW - 3 * DAY],
    ['c:/dev/beta', NOW - 2 * HOUR],
    ['c:/dev/gamma', NOW - 20 * DAY],
    ['c:/dev/delta', NOW - 200 * DAY],
  ]);
  const list = hubProjects([], repo, {}, NOW, { favourites: ['c:/dev/gamma', 'c:/dev/gone'], lastActivity });

  it('marks the starred projects and knows when each was last worked on', () => {
    expect(list.filter((project) => project.isFavourite).map((project) => project.name)).toEqual(['gamma']);
    expect(one(list, 'beta').lastActivityAt).toBe(NOW - 2 * HOUR);
    expect(one(list, 'epsilon').lastActivityAt).toBeNull();
    // Without the extras nothing is starred and nothing is known.
    expect(hubProjects([], repo)[0]).toMatchObject({ isFavourite: false, lastActivityAt: null });
  });

  it('takes a live session over what the logs were last read to', () => {
    const live = active('alpha', { sessions: [sessionIn('c:\\dev\\alpha', 'working', { lastActivityAt: NOW - 1_000 })] });
    const old = active('beta', { sessions: [sessionIn('c:\\dev\\beta', 'done', { lastActivityAt: NOW - 9 * HOUR })] });
    const joined = hubProjects([live, old], repo, {}, NOW, { lastActivity });
    expect(one(joined, 'alpha').lastActivityAt).toBe(NOW - 1_000);
    expect(one(joined, 'beta').lastActivityAt).toBe(NOW - 2 * HOUR);
  });

  it('offers a Favourites filter with its count', () => {
    expect(HUB_FILTERS.map((entry) => entry.id)).toEqual(['all', 'favourites', 'scrum', 'needs-me', 'running', 'open']);
    expect(filterProjects(list, 'favourites', '').map((project) => project.name)).toEqual(['gamma']);
    expect(filterCounts(list, '').favourites).toBe(1);
    expect(filterCounts(list, 'alp').favourites).toBe(0);
  });

  it('puts a starred project ahead of the others in its folder, behind the ones that need the owner', () => {
    const urgent = hubProjects(
      [],
      [repoProject('alpha'), repoProject('gamma'), scrumRepo('zeta', { cards: [card({ holds: 'x' })] })],
      {},
      NOW,
      { favourites: ['c:/dev/gamma'] },
    );
    expect(groupProjects(urgent)[0]?.projects.map((project) => project.name)).toEqual(['zeta', 'gamma', 'alpha']);
    expect(groupProjects(urgent, 'name')[0]?.projects.map((project) => project.name)).toEqual(['alpha', 'gamma', 'zeta']);
  });

  it('lists by last activity under how long ago it was, never-worked-on projects last', () => {
    expect(HUB_SORTS.map((entry) => entry.id)).toEqual(['urgency', 'latest', 'name']);
    const groups = groupProjects(list, 'latest', NOW);
    expect(groups.map((group) => [group.label, group.projects.map((project) => project.name)])).toEqual([
      ['Today', ['beta']],
      ['Last 7 days', ['alpha']],
      ['Last 30 days', ['gamma']],
      ['Longer ago', ['delta']],
      ['No sessions yet', ['epsilon']],
    ]);
  });

  it('draws the line between today and the days before at local midnight', () => {
    const midnight = new Date(2026, 11, 7).getTime();
    expect(recencyGroup(midnight, NOW)).toBe('Today');
    expect(recencyGroup(midnight - 1, NOW)).toBe('Last 7 days');
    expect(recencyGroup(midnight - 6 * DAY, NOW)).toBe('Last 7 days');
    expect(recencyGroup(midnight - 6 * DAY - 1, NOW)).toBe('Last 30 days');
    expect(recencyGroup(midnight - 29 * DAY - 1, NOW)).toBe('Longer ago');
    expect(recencyGroup(null, NOW)).toBe('No sessions yet');
  });

  it('says how long ago a project was worked on', () => {
    expect(lastWorkedText(NOW - 3 * HOUR, NOW)).toBe('3h ago');
    expect(lastWorkedText(NOW - 12 * DAY, NOW)).toBe('12d ago');
    expect(lastWorkedText(NOW + 5_000, NOW)).toBe('just now');
    expect(lastWorkedText(null, NOW)).toBeNull();
  });
});

describe('upcomingSprints', () => {
  it('lists the planned sprints in their order, then the done ones not filed yet, and never the running one', () => {
    const sprints = [
      { id: 'S09', state: 'done' as const },
      { id: 'S10', state: 'running' as const },
      { id: 'S11', state: 'planned' as const },
      { id: 'S12', state: 'planned' as const },
    ];
    const { planned, finished } = upcomingSprints(sprints);
    expect(planned.map((sprint) => sprint.id)).toEqual(['S11', 'S12']);
    expect(finished.map((sprint) => sprint.id)).toEqual(['S09']);
    expect(upcomingSprints([])).toEqual({ planned: [], finished: [] });
  });
});

describe('hubSubtitle', () => {
  it('names the projects, the folders and the age of the scan', () => {
    const list = hubProjects([], [repoProject('a', { group: 'x' }), repoProject('b', { group: 'y' }), repoProject('c', { group: 'y' })]);
    expect(hubSubtitle(list, NOW - 120_000, NOW)).toBe('3 projects in 2 folders - scanned 2m ago');
    expect(hubSubtitle(list.slice(0, 1), null, NOW)).toBe('1 project in 1 folder');
    expect(hubSubtitle([], null, NOW)).toBe('0 projects');
  });
});

describe('liveText', () => {
  const build = (view: ProjectView | null): string | null => {
    const project = hubProjects(view === null ? [] : [view], [repoProject('alpha')])[0];
    return project === undefined ? null : liveText(project);
  };
  it('says what is open and what works', () => {
    expect(build(null)).toBeNull();
    expect(build(active('alpha'))).toBe('window open');
    const path = 'c:\\dev\\alpha';
    const two = [sessionIn(path, 'working'), sessionIn(path, 'working', { host: 'wsl:U' })];
    expect(build(active('alpha', { hasWindow: false, sessions: two }))).toBe('2 sessions working');
    expect(build(active('alpha', { sessions: [sessionIn(path, 'working')] }))).toBe('window open - 1 session working');
    expect(build(active('alpha', { hasWindow: false, sessions: [sessionIn(path, 'waiting')] }))).toBe('1 session waiting');
    expect(build(active('alpha', { hasWindow: false, sessions: [sessionIn(path, 'done')] }))).toBe('1 session');
  });
});

describe('the project page', () => {
  it('builds six stat tiles, amber only for cards that hold work', () => {
    const scrum = scrumSummary('p', {
      milestonesDone: 3,
      milestonesTotal: 10,
      milestone: { id: 'M4', name: 'x' },
      sprintsDone: 9,
      backlog: { open: 18, ready: 6, unplanned: 12 },
      techDebt: { count: 7, limit: 20, due: false },
    });
    const tiles = statTiles(scrum, { open: 3, holding: 1 });
    expect(tiles.map((t) => [t.id, t.value])).toEqual([
      ['milestones', '3/10'],
      ['sprints', '9'],
      ['stories', '18'],
      ['unassigned', '12'],
      ['cards', '3'],
      ['debt', '7/20'],
    ]);
    expect(tiles.find((t) => t.id === 'stories')?.sub).toBe('6 ready');
    // With the detail read, the line counts the stories' own statuses: in-progress is no draft.
    const read = statTiles(scrum, { open: 3, holding: 1 }, [
      { status: 'ready' },
      { status: 'ready' },
      { status: 'draft' },
      { status: 'in-progress' },
      { status: 'blocked' },
    ]);
    expect(read.find((t) => t.id === 'stories')?.sub).toBe('2 ready, 1 draft, 2 in work');
    expect(statTiles(scrum, { open: 0, holding: 0 }, [{ status: 'ready' }]).find((t) => t.id === 'stories')?.sub).toBe('1 ready');
    expect(statTiles(scrum, { open: 0, holding: 0 }, []).find((t) => t.id === 'stories')?.sub).toBe('none');
    expect(tiles.filter((t) => t.warn).map((t) => t.id)).toEqual(['cards']);
    expect(statTiles(scrum, { open: 2, holding: 0 }).some((t) => t.warn)).toBe(false);
  });

  it('filters the stories and counts each filter', () => {
    const stories = [
      { id: '1', sprintId: 'S1' },
      { id: '2', sprintId: null },
      { id: '3', sprintId: null },
    ];
    expect(filterStories(stories, 'all')).toHaveLength(3);
    expect(filterStories(stories, 'unassigned').map((s) => s.id)).toEqual(['2', '3']);
    expect(filterStories(stories, 'in-sprint').map((s) => s.id)).toEqual(['1']);
    expect(storyCounts(stories)).toEqual({ all: 3, unassigned: 2, 'in-sprint': 1 });
  });

  it('maps story and sprint states to chip tones', () => {
    expect(storyTone('blocked')).toBe('bad');
    expect(storyTone('In-Progress')).toBe('info');
    expect(storyTone('ready')).toBe('ok');
    expect(storyTone('draft')).toBe('muted');
    expect(storyTone('whatever')).toBeUndefined();
    expect(sprintTone('running')).toBe('info');
    expect(sprintTone('done')).toBe('ok');
    expect(sprintTone('planned')).toBe('muted');
  });

  it('says what is next when no sprint runs', () => {
    expect(nextLine(scrumSummary('p', { nextPlanned: { id: 'S10', storyCount: 5 } }))).toBe(
      'No sprint running - next S10 planned (5 stories)',
    );
    expect(nextLine(scrumSummary('p', { nextPlanned: { id: 'S10', storyCount: 1 } }))).toBe(
      'No sprint running - next S10 planned (1 story)',
    );
    expect(nextLine(scrumSummary('p'))).toBe('No sprint running');
    expect(nextLine(scrumSummary('p', { sprint: sprint() }))).toBeNull();
    expect(nextLine(scrumSummary('p', { releasing: { id: 'S1', title: 't', step: null } }))).toBeNull();
  });

  it('explains attention from the active project, else from the scrum flags', () => {
    const scrum = scrumSummary('p', {
      attention: { stalled: true, stalledMinutes: 18, blocked: true, blockedStory: '026', releaseNo: true, releaseMissed: false },
    });
    expect(attentionNotes(scrum, null)).toEqual(['stalled 18m', 'blocked on 026', 'release verdict is NO']);
    expect(attentionNotes(scrum, active('p', { attentionReasons: ['1 session needs you'] }))).toEqual(['1 session needs you']);
    expect(attentionNotes(null, null)).toEqual([]);
  });

  it('lists the waiting cards: holding first, then oldest, snoozed last, answered counted', () => {
    const scrum = scrumSummary('p', {
      cards: [
        card({ id: 'A001', created: '2026-12-01' }),
        card({ id: 'A002', created: '2026-12-06', holds: 'x' }),
        card({ id: 'A003', created: '2026-11-01', holds: 'y' }),
        card({ id: 'A004', created: '2026-10-01', holds: 'z' }),
        card({ id: 'A005', status: 'answered' }),
      ],
    });
    const result = waitingCards('k', scrum, { 'k#A004': NOW + 5000 }, NOW);
    expect(result.open.map((c) => c.card.id)).toEqual(['A003', 'A002', 'A001', 'A004']);
    expect(result.open.map((c) => c.isLater)).toEqual([false, false, false, true]);
    expect(result.open[0]?.ageDays).toBe(36);
    expect(result.answered).toBe(1);
    expect(waitingCards('k', null, {}, NOW)).toEqual({ open: [], answered: 0 });
  });

  it('fingerprints what the page shows, not the clock', () => {
    const base = (over: Parameters<typeof scrumSummary>[1] = {}): string =>
      projectFingerprint(hubProjects([], [scrumRepo('a', over)], {}, NOW)[0] ?? null);
    expect(base({ readAt: 1 })).toBe(base({ readAt: 2 }));
    expect(base({ bandLine: 'x' })).not.toBe(base({ bandLine: 'y' }));
    expect(base({ cards: [card()] })).not.toBe(base());
    expect(projectFingerprint(null)).toBe('');
  });
});

describe('milestone label', () => {
  it('does not repeat an id the name already starts with', () => {
    const label = (id: string, name: string): string | null =>
      hubProjects([], [scrumRepo('a', { milestone: { id, name } })])[0]?.milestone ?? null;
    expect(label('M2', 'Payments')).toBe('M2 Payments');
    expect(label('M2', 'M2 Payments')).toBe('M2 Payments');
    expect(label('M2', '')).toBe('M2');
  });
});
