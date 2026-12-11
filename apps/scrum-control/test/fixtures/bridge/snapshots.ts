/**
 * Snapshots of fixture projects that the bridge's report is built from. They reproduce the
 * Kingdom's example payload `report.json` (copied beside this file).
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

/** The first project of `report.json`. */
export const kingdomSnapshot = (): Snapshot =>
  fixtureSnapshot({
    stage: { name: 'stable', isDefault: false, signals: [SECRET_TEXT], advice: [] },
    milestones: [{ id: 'M32', name: 'Court', status: 'in-progress', sprints: ['S88'], note: SECRET_TEXT }],
    sprints: [
      {
        id: 'S88',
        title: 'The bridge',
        status: 'in-progress',
        milestone: 'M32 Court',
        stories: [
          { id: '613', title: 'a', isDone: true },
          { id: '614', title: 'b', isDone: false },
          { id: '615', title: 'c', isDone: false },
          { id: '616', title: 'd', isDone: false },
          { id: '617', title: 'e', isDone: false },
        ],
        lastTrail: SECRET_TEXT,
        flow,
        trailAt: 1,
      },
    ],
    stories: [
      story('614', 'ai-scrum keeps the ideas that reach a project', 'ready'),
      story('615', 'Scrum Control reports the chosen projects to the court', 'draft'),
    ],
    cards: [card('A012', 'decide', 'Which gate for the merge?', 'the merge'), card('A013', 'look', 'Look at the new window', null)],
    techDebt: { ...emptyTechDebt, count: 3 },
    release: { kind: 'yes', verdict: `releasable: yes · ${SECRET_TEXT}`, step: 'release-check', isRunning: false },
  });

/** The second project of `report.json`: a prototype with nothing yet. */
export const notesSnapshot = (): Snapshot => fixtureSnapshot({ readAt: Date.parse('2026-12-10T08:30:02.000Z') });
