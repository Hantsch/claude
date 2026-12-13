/**
 * Snapshots of fixture projects that the bridge's report is built from. They reproduce the
 * Kingdom's version-2 example payload `report-v2.json` (copied beside this file).
 * Fields the report must never carry are filled with marker text, so a leak shows up in a test.
 */

import type { Snapshot } from '../../../src/core/scrum/parser.ts';

export const SECRET_TEXT = 'SECRET-STORY-TEXT';
export const SECRET_PATH = 'C:\\dev\\secret-folder';

const emptyTechDebt = { count: 0, limit: 10, roadmapItems: 0, stories: [] };

export function fixtureSnapshot(overrides: Record<string, unknown>): Snapshot {
  return {
    root: SECRET_PATH,
    hasScrum: true,
    versions: [],
    phase: null,
    stage: { name: 'prototype', isDefault: false, signals: [SECRET_TEXT], advice: [] },
    milestones: [],
    sprints: [],
    doneSprints: 0,
    stories: [],
    doneStories: 0,
    openTopics: [SECRET_TEXT],
    cards: [],
    closedCards: 0,
    intake: [],
    intakeSkipped: [],
    techDebt: emptyTechDebt,
    architect: { every: 20, since: 0, lastReview: null, hasSkill: false },
    launch: {},
    branching: null,
    releaseProfile: null,
    releasing: null,
    release: null,
    lastRelease: null,
    record: null,
    readAt: Date.parse('2026-12-10T08:30:00.000Z'),
    ...overrides,
  } as unknown as Snapshot;
}

const flow = { phase: 'build' };

const story = (id: string, title: string, status: string) => ({
  id,
  title,
  status,
  kind: 'feature',
  deliverablesDone: 0,
  deliverablesTotal: 0,
  requirement: [SECRET_TEXT],
  criteria: [SECRET_TEXT],
});

const card = (id: string, kind: string, title: string, holds: string | null) => ({
  id,
  path: `docs/asks/${id}-x.md`,
  kind,
  status: 'open',
  title,
  story: null,
  storyTitle: null,
  sprint: null,
  holds,
  assumed: null,
  created: null,
  context: [SECRET_TEXT],
});

/** The first project of `report-v2.json`. */
export const kingdomSnapshot = (): Snapshot =>
  fixtureSnapshot({
    stage: { name: 'stable', isDefault: false, signals: [SECRET_TEXT], advice: [] },
    milestones: [{ id: 'M32', name: 'Court', status: 'in-progress', sprints: ['S88'], note: SECRET_TEXT }],
    sprints: [
      {
        id: 'S88',
        title: 'The bridge',
        status: 'done',
        milestone: 'M32 Court',
        stories: [
          { id: '613', title: 'a', isDone: true },
          { id: '614', title: 'b', isDone: true },
          { id: '615', title: 'c', isDone: true },
          { id: '616', title: 'd', isDone: true },
          { id: '617', title: 'e', isDone: true },
        ],
        lastTrail: SECRET_TEXT,
        flow,
        trailAt: 1,
      },
    ],
    stories: [story('620', 'The order of the projects', 'done')],
    cards: [],
    intakeKnown: true,
    ideasFolder: 'docs/ideas',
    intake: [
      {
        id: 'idee-2',
        path: 'docs/intake/idee-2.md',
        title: SECRET_TEXT,
        status: 'story',
        source: SECRET_TEXT,
        created: null,
        story: '620',
        storyIds: ['620', '641'],
        stories: [
          { id: '620', title: 'The order of the projects', status: 'done', sprint: 'S88', doneOn: '2026-12-09' },
          { id: '641', title: 'A follow-up', status: 'draft', sprint: null, doneOn: null },
        ],
        rank: null,
        text: SECRET_TEXT,
      },
    ],
    techDebt: { ...emptyTechDebt, count: 3 },
    release: { kind: 'yes', verdict: `releasable: yes · ${SECRET_TEXT}`, step: 'release-check', isRunning: false },
    lastRelease: { version: '0.22.0', date: '2026-12-10' },
  });

/** The second project of `report-v2.json`: a prototype with nothing yet. */
export const notesSnapshot = (): Snapshot => fixtureSnapshot({ readAt: Date.parse('2026-12-10T08:30:02.000Z') });

/** The Kingdom project plus cards (the v2 example carries none), to cover the card mapping. */
export const kingdomSnapshotWithCards = (): Snapshot =>
  ({
    ...kingdomSnapshot(),
    cards: [card('A012', 'decide', 'Which gate for the merge?', 'the merge'), card('A013', 'look', 'Look at the new window', null), card('A014', 'do', 'Rotate the key', null), card('A015', 'weird', 'Unknown kind', null)],
  }) as unknown as Snapshot;

/** The first project of `report-with-ideas.json`: the Kingdom plus idea files; the scanner's extra fields carry markers. */
export const kingdomSnapshotWithIdeas = (): Snapshot =>
  ({
    ...kingdomSnapshot(),
    ideas: [
      {
        id: 'idea-book',
        title: 'The idea book',
        summary: 'Ideas a project already holds appear in the idea book.',
        date: '2026-12-08',
        stories: [{ id: '620', title: 'The order of the projects', status: 'done', sprint: 'S88', doneOn: '2026-12-09' }],
        intake: 'idee-2',
        path: SECRET_PATH,
        body: SECRET_TEXT,
      },
      { id: 'loose-thought', title: 'A loose thought', summary: 'Not taken by any story yet.', date: null, stories: [], intake: null },
    ],
  }) as unknown as Snapshot;

/** The Kingdom's two plan results, with the fields the report must not carry (path, planned, phase) set to markers. */
export const kingdomSnapshotWithPlans = (): Snapshot =>
  ({
    ...kingdomSnapshot(),
    intakeKnown: true,
    intake: [],
    plans: [
      {
        card: 'idee-9',
        from: 'idea',
        path: SECRET_PATH,
        choice: 'stories',
        why: 'Ein Beet ist klein genug für zwei Stories.',
        concept: null,
        planned: '2026-12-13T09:00:00.000Z',
        stories: [
          { id: '701', title: 'Beet hinter dem Haus', sentence: 'Der König sieht ein Kräuterbeet hinter dem Haus.' },
          { id: '702', title: 'Kräuter ernten', sentence: 'Die Königin erntet Kräuter für die Küche.' },
        ],
        phases: [{ number: 1, title: 'Beet', text: 'Das Beet steht, die Kräuter wachsen.' }],
        assumptions: ['Das Beet braucht keine Pflege.'],
        questions: [{ text: 'Welche Kräuter sollen wachsen?', card: 'A3' }],
      },
      {
        card: 'idee-4',
        from: 'intake',
        path: SECRET_PATH,
        choice: 'concept',
        why: 'Die Vorratsliste braucht erst ein Konzept.',
        concept: 'docs/concepts/vorratsliste.md',
        planned: null,
        stories: [],
        phases: [],
        assumptions: [],
        questions: [],
      },
    ],
  }) as unknown as Snapshot;
