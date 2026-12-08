/** The Active view's project rows (CONCEPT section 7): the row model, the header subtitle, session rows. */

import { describe, expect, it } from 'vitest';
import { normalizePathKey } from '../../src/core/adapters/claude/paths.ts';
import type { OpenFolder } from '../../src/core/projects/openWindows.ts';
import { buildProjects } from '../../src/core/projects/projects.ts';
import type { ProjectView } from '../../src/core/projects/types.ts';
import type { ProjectScrumSummary } from '../../src/core/scrum/types.ts';
import {
  activeSubtitle,
  hasUnseen,
  milestoneLabel,
  runningSubagents,
  sessionRow,
  sprintRunning,
  wslDistros,
} from '../../src/renderer/lib/projectRows.ts';
import { scrumSummary, sessionIn, sprint, summaryMap } from '../fixtures/projects.ts';

type Session = ReturnType<typeof sessionIn>;

function view(path: string, summary: ProjectScrumSummary, sessions: Session[] = []): ProjectView {
  const folder: OpenFolder = { path, key: normalizePathKey(path), pid: 7, via: 'lock' };
  const [project] = buildProjects({ openFolders: [folder], sessions, summaries: summaryMap(summary) });
  if (!project) throw new Error('project was not shown');
  return project;
}

const P = 'c:\\p\\claude';
const building = (path = P, overrides: Partial<ProjectScrumSummary> = {}, sessions: Session[] = []): ProjectView =>
  view(path, scrumSummary(path, { sprint: sprint(), bandLine: 'S14 Build 4/12 · 026 D4/5', ...overrides }), sessions);

describe('sprintRunning', () => {
  it('is true while a sprint is in progress', () => {
    expect(sprintRunning(building())).toBe(true);
  });

  it('counts a sprint in phase 4 as running', () => {
    const releasing = view('c:\\p\\r', scrumSummary('c:\\p\\r', { releasing: { id: 'S09', title: 'x', step: null } }));
    expect(sprintRunning(releasing)).toBe(true);
  });

  it('is false for an idle project and for one without ai-scrum', () => {
    expect(sprintRunning(view('c:\\p\\idle', scrumSummary('c:\\p\\idle')))).toBe(false);
  });
});

describe('milestoneLabel', () => {
  it('joins id and name, without repeating an id the name already starts with', () => {
    expect(milestoneLabel(scrumSummary(P, { milestone: { id: 'M3', name: 'Login' } }))).toBe('M3 Login');
    const long = { id: 'M12', name: 'M12 — Phase 2: backend spec for the product-service' };
    expect(milestoneLabel(scrumSummary(P, { milestone: long }))).toBe(long.name);
    expect(milestoneLabel(scrumSummary(P))).toBeNull();
    expect(milestoneLabel(null)).toBeNull();
  });
});

describe('wslDistros', () => {
  it('names the WSL distros among the hosts', () => {
    expect(wslDistros({ hosts: ['windows', 'wsl:Ubuntu', 'wsl:Debian'] })).toEqual(['Ubuntu', 'Debian']);
    expect(wslDistros({ hosts: ['windows'] })).toEqual([]);
  });
});

describe('activeSubtitle', () => {
  it('counts projects, running sprints and the ones that need you', () => {
    const projects = [
      building('c:\\p\\a', {}, [sessionIn('c:\\p\\a', 'waiting')]),
      building('c:\\p\\b'),
      view('c:\\p\\c', scrumSummary('c:\\p\\c')),
    ];
    expect(activeSubtitle(projects)).toBe('3 projects · 2 sprints running · 1 needs you');
  });

  it('leaves a zero part out and says what the view is for when nothing is open', () => {
    expect(activeSubtitle([view('c:\\p\\c', scrumSummary('c:\\p\\c'))])).toBe('1 project');
    expect(activeSubtitle([])).toBe('Open VS Code windows and live sessions');
  });
});

describe('hasUnseen', () => {
  it('is true while a waiting or finished session has not been acknowledged', () => {
    const open = building(P, {}, [sessionIn(P, 'done')]);
    expect(hasUnseen([open])).toBe(true);
    const seen = building(P, {}, [sessionIn(P, 'done', { seen: true })]);
    expect(hasUnseen([seen])).toBe(false);
    expect(hasUnseen([building(P, {}, [sessionIn(P, 'working')])])).toBe(false);
    expect(hasUnseen([])).toBe(false);
  });
});

describe('sessionRow', () => {
  const NOW = 10 * 60_000;

  it('words a turn in flight as a duration and a settled state as an age', () => {
    const working = sessionRow(sessionIn(P, 'working', { statusSince: NOW - 4 * 60_000, title: ' Fix login ' }), NOW);
    expect(working).toMatchObject({ title: 'Fix login', statusLabel: 'working', since: 'for 4m', attention: false, distro: null });
    const done = sessionRow(sessionIn(P, 'done', { statusSince: NOW - 3 * 60_000 }), NOW);
    expect(done).toMatchObject({ since: '3m ago', unseen: true, attention: false, title: 'session' });
  });

  it('marks only an unseen waiting session in amber, and clears it once it is seen', () => {
    expect(sessionRow(sessionIn(P, 'waiting'), 0)).toMatchObject({ attention: true, unseen: true });
    expect(sessionRow(sessionIn(P, 'waiting', { seen: true }), 0)).toMatchObject({ attention: false, unseen: false });
  });

  it('names the WSL distro and counts the running subagents through the tree', () => {
    const run = (status: 'running' | 'completed' | 'launched', children: never[] = []) => ({ status, children }) as never;
    const nested = [run('running', [run('running'), run('completed')] as never[]), run('launched')];
    expect(runningSubagents(nested)).toBe(2);
    expect(sessionRow(sessionIn(P, 'working', { host: 'wsl:Ubuntu', subagents: nested }), 0)).toMatchObject({
      distro: 'Ubuntu',
      subagents: 2,
    });
  });
});
