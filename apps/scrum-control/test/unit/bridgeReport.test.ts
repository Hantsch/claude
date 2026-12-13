/**
 * The bridge's report (AC5-AC7): built by a pure function from fixture snapshots, equal to the
 * Kingdom's example payload, holding only the contract's fields and only the ticked projects.
 * The example files in `test/fixtures/bridge/` are copies; the Kingdom's `packages/shared/src/bridge`
 * is the source of truth.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCourtAddress, reportUrl } from '../../src/core/bridge/address.ts';
import { BRIDGE_CONTRACT_VERSION, BRIDGE_LIMITS, checkBridgeReport, type BridgeReport } from '../../src/core/bridge/contract.ts';
import { bridgeKeys, buildReport, reportFingerprint, type BridgeSource } from '../../src/core/bridge/report.ts';
import type { Snapshot } from '../../src/core/scrum/parser.ts';
import { kingdomSnapshot, kingdomSnapshotWithCards, kingdomSnapshotWithIdeas, kingdomSnapshotWithPlans, notesSnapshot, SECRET_PATH, SECRET_TEXT } from '../fixtures/bridge/snapshots.ts';

const example = (name: string): unknown => JSON.parse(readFileSync(new URL(`../fixtures/bridge/${name}`, import.meta.url), 'utf8'));

const sources = (): BridgeSource[] => [
  { pathKey: 'c:/dev/kingdom', name: 'T&T Kingdom', sensitive: false, snapshot: kingdomSnapshot() },
  { pathKey: 'c:/dev/notes', name: 'Private notes', sensitive: true, snapshot: notesSnapshot() },
];

const PROJECT_FIELDS = ['key', 'name', 'sensitive', 'stage', 'milestone', 'sprints', 'stories', 'cards', 'techDebt', 'release', 'readAt', 'lastRelease'];

// The example lists an idea's stories in id order; the report puts the not-done ones first (own test below).
const byId = (report: BridgeReport): BridgeReport => ({
  ...report,
  projects: report.projects.map((p) => ({ ...p, intake: p.intake?.map((i) => ({ ...i, stories: i.stories?.slice().sort((a, b) => a.id.localeCompare(b.id)) })) })),
});

describe('buildReport', () => {
  it('builds the Kingdom\'s report example from fixture projects, sent at the current contract version', () => {
    expect(byId(buildReport(sources()))).toEqual(byId({ ...(example('report-v2.json') as BridgeReport), contract: BRIDGE_CONTRACT_VERSION }));
  });

  it('fits the contract, and the contract\'s own checks still tell the good example from the bad one', () => {
    expect(checkBridgeReport(buildReport(sources())).ok).toBe(true);
    expect(checkBridgeReport(example('report-v2.json')).ok).toBe(true);
    expect(checkBridgeReport(example('report.json')).ok).toBe(true);
    expect(checkBridgeReport(example('report-with-intake.json')).ok).toBe(true);
    expect(checkBridgeReport(example('report-with-ideas.json')).ok).toBe(true);
    expect(checkBridgeReport(example('report-v3-plans.json')).ok).toBe(true);
    expect(checkBridgeReport(example('report-bad.json')).ok).toBe(false);
    expect(buildReport([]).contract).toBe(BRIDGE_CONTRACT_VERSION);
  });

  it('maps cards to kind, title and holdsWork, with no other field', () => {
    const report = buildReport([{ pathKey: 'c:/dev/kingdom', name: 'T&T Kingdom', sensitive: false, snapshot: kingdomSnapshotWithCards() }]);
    const cards = report.projects[0]!.cards;
    expect(cards.map((c) => [c.id, c.kind, c.holdsWork])).toEqual([['A012', 'decide', true], ['A013', 'look', false], ['A014', 'do', false], ['A015', 'look', false]]);
    for (const card of cards) expect(Object.keys(card).sort()).toEqual(['holdsWork', 'id', 'kind', 'title']);
    expect(JSON.stringify(report)).not.toContain(SECRET_TEXT);
    expect(checkBridgeReport(report).ok).toBe(true);
  });

  it('holds only the contract\'s fields: no path, no code, no story text, no session data (AC6)', () => {
    const report = buildReport(sources());
    for (const project of report.projects) {
      expect(Object.keys(project).sort()).toEqual([...PROJECT_FIELDS, ...(project.intake === undefined ? [] : ['intake'])].sort());
      if (project.lastRelease) expect(Object.keys(project.lastRelease).sort()).toEqual(['date', 'version']);
      for (const item of project.intake ?? []) {
        expect(Object.keys(item).sort()).toEqual(['id', 'status', 'stories', 'story']);
        for (const idea of item.stories ?? []) expect(Object.keys(idea).sort()).toEqual(['doneOn', 'id', 'sprint', 'status', 'title']);
      }
      for (const sprint of project.sprints) expect(Object.keys(sprint).sort()).toEqual(['id', 'status', 'storiesDone', 'storiesTotal', 'title']);
      for (const story of project.stories) expect(Object.keys(story).sort()).toEqual(['id', 'status', 'title']);
      for (const card of project.cards) expect(Object.keys(card).sort()).toEqual(['holdsWork', 'id', 'kind', 'title']);
    }
    // The fixtures carry markers in every field the report must not read.
    const text = JSON.stringify(report);
    expect(text).not.toContain(SECRET_TEXT);
    expect(text).not.toContain('secret-folder');
    expect(text).not.toContain(SECRET_PATH.replace(/\\/g, '\\\\'));
    expect(text).not.toContain('c:/dev');
  });

  it('reports the intake items of a project whose ai-scrum knows the intake: id, status and story, the fates first', () => {
    const item = (id: string, status: string, story: string | null) => ({ id, path: `docs/intake/${id}.md`, title: `T ${id}`, status, source: 'Kingdom', created: null, story, storyIds: story === null ? [] : [story], stories: [], rank: null, text: SECRET_TEXT });
    const snapshot = { ...kingdomSnapshot(), intakeKnown: true, intakeFolder: 'docs/intake', intake: [item('o1', 'open', null), item('t1', 'taken', '620'), item('d1', 'dropped', null)] } as unknown as Snapshot;
    const report = buildReport([{ pathKey: 'a', name: 'kingdom', sensitive: false, snapshot }]);
    expect(report.projects[0]!.intake).toEqual([
      { id: 't1', status: 'taken', story: '620', stories: [] },
      { id: 'd1', status: 'dropped', story: null, stories: [] },
      { id: 'o1', status: 'open', story: null, stories: [] },
    ]);
    expect(checkBridgeReport(report).ok).toBe(true);
    expect(JSON.stringify(report)).not.toContain(SECRET_TEXT);
    expect(JSON.stringify(report)).not.toContain('docs/intake');
    // A change of an item's fate is a change to report.
    const before = reportFingerprint(report);
    snapshot.intake[0]!.status = 'dropped';
    expect(reportFingerprint(buildReport([{ pathKey: 'a', name: 'kingdom', sensitive: false, snapshot }]))).not.toBe(before);
  });

  it('leaves the intake out while the project\'s ai-scrum does not know it, and reports an empty one as empty', () => {
    expect('intake' in buildReport(sources()).projects[1]!).toBe(false);
    const known = { ...kingdomSnapshot(), intakeKnown: true, intake: [] } as unknown as Snapshot;
    expect(buildReport([{ pathKey: 'a', name: 'kingdom', sensitive: false, snapshot: known }]).projects[0]!.intake).toEqual([]);
  });

  it('puts the stories not done first, clips them and reports at most the contract\'s limit', () => {
    const idea = (id: string, status: string) => ({ id, title: 'x'.repeat(500), status, sprint: null, doneOn: null });
    const many = [idea('d1', 'done'), idea('n1', 'ready'), ...Array.from({ length: 30 }, (_, i) => idea(`m${i}`, 'draft'))];
    const item = { id: 'i', path: 'p', title: 't', status: 'open', source: 's', created: null, story: null, storyIds: [], stories: many, rank: null, text: SECRET_TEXT };
    const snapshot = { ...kingdomSnapshot(), intakeKnown: true, intake: [item] } as unknown as Snapshot;
    const report = buildReport([{ pathKey: 'a', name: 'kingdom', sensitive: false, snapshot }]);
    const stories = report.projects[0]!.intake![0]!.stories!;
    expect(stories).toHaveLength(BRIDGE_LIMITS.ideaStories);
    expect(stories[0]!.id).toBe('n1');
    expect(stories.some((st) => st.id === 'd1')).toBe(false);
    expect([...stories[0]!.title]).toHaveLength(BRIDGE_LIMITS.title);
    expect(checkBridgeReport(report).ok).toBe(true);
  });

  it('builds the Kingdom\'s example with idea files', () => {
    const sourcesWithIdeas = [sources()[0]!, sources()[1]!].map((s, i) => (i === 0 ? { ...s, snapshot: kingdomSnapshotWithIdeas() } : s));
    expect(byId(buildReport(sourcesWithIdeas))).toEqual(byId({ ...(example('report-with-ideas.json') as BridgeReport), contract: BRIDGE_CONTRACT_VERSION }));
  });

  it('builds the Kingdom\'s example with plan results', () => {
    const report = buildReport([{ pathKey: 'c:/dev/kingdom', name: 'T&T Kingdom', sensitive: false, snapshot: kingdomSnapshotWithPlans() }]);
    expect(report.projects[0]!.plans).toEqual((example('report-v3-plans.json') as BridgeReport).projects[0]!.plans);
  });

  it('reports each plan result with its card, cut to the contract\'s limits', () => {
    const L = BRIDGE_LIMITS;
    const base = (kingdomSnapshotWithPlans() as unknown as { plans: Record<string, unknown>[] }).plans[0]!;
    const long = (n: number): string => 'x'.repeat(n + 50);
    const big = {
      ...base,
      why: long(L.sentence),
      stories: Array.from({ length: L.planStories + 5 }, (_, i) => ({ id: `s${i}`, title: 'T', sentence: long(L.sentence) })),
      phases: Array.from({ length: L.planPhases + 5 }, (_, i) => ({ number: i + 1, title: 'P', text: long(L.phaseText) })),
      assumptions: Array.from({ length: L.planLines + 5 }, () => long(L.sentence)),
      questions: Array.from({ length: L.planLines + 5 }, () => ({ text: long(L.question), card: null })),
    };
    const snapshot = { ...kingdomSnapshotWithPlans(), plans: Array.from({ length: L.plans + 5 }, (_, i) => ({ ...big, card: `c${i}` })) } as unknown as Snapshot;
    const report = buildReport([{ pathKey: 'c:/dev/kingdom', name: 'K', sensitive: false, snapshot }]);
    const plans = report.projects[0]!.plans!;
    expect(plans).toHaveLength(L.plans);
    expect(plans[0]!.card).toBe('c0');
    expect(plans[0]!.stories).toHaveLength(L.planStories);
    expect(plans[0]!.phases).toHaveLength(L.planPhases);
    expect(plans[0]!.assumptions).toHaveLength(L.planLines);
    expect(plans[0]!.questions).toHaveLength(L.planLines);
    expect([...plans[0]!.why]).toHaveLength(L.sentence);
    expect([...plans[0]!.phases[0]!.text]).toHaveLength(L.phaseText);
    expect([...plans[0]!.questions[0]!.text]).toHaveLength(L.question);
    expect(checkBridgeReport(report).ok).toBe(true);
    const own = buildReport([{ pathKey: 'c:/dev/kingdom', name: 'K', sensitive: false, snapshot: kingdomSnapshotWithPlans() }]);
    expect(checkBridgeReport(own).ok).toBe(true);
    const text = JSON.stringify(own);
    expect(text).not.toContain('secret-folder');
    expect(text).not.toContain('planned');
    expect(Object.keys(own.projects[0]!.plans![0]!).sort()).toEqual(['assumptions', 'card', 'choice', 'concept', 'from', 'phases', 'questions', 'stories', 'why']);
  });

  it('leaves plans out when the project\'s ai-scrum does not know the intake', () => {
    const snapshot = { ...kingdomSnapshotWithPlans(), intakeKnown: false } as unknown as Snapshot;
    expect(buildReport([{ pathKey: 'a', name: 'K', sensitive: false, snapshot }]).projects[0]).not.toHaveProperty('plans');
  });

  it('holds only the contract\'s fields of an idea file', () => {
    const text = JSON.stringify(buildReport([{ pathKey: 'c:/dev/kingdom', name: 'K', sensitive: false, snapshot: kingdomSnapshotWithIdeas() }]));
    expect(text).not.toContain(SECRET_TEXT);
    expect(text).not.toContain('secret-folder');
  });

  it('drops an idea whose id the contract would refuse, and the report stays valid', () => {
    const snapshot = kingdomSnapshotWithIdeas();
    const bad = { ...snapshot.ideas![0]!, id: 'Big Idea' };
    const report = buildReport([{ pathKey: 'c:/dev/kingdom', name: 'K', sensitive: false, snapshot: { ...snapshot, ideas: [bad, ...snapshot.ideas!] } }]);
    expect(report.projects[0]!.ideas!.map((i) => i.id)).not.toContain('Big Idea');
    expect(checkBridgeReport(report).ok).toBe(true);
  });

  it('sends no date the contract would refuse: a typed one becomes null and the report stays valid', () => {
    const snapshot = kingdomSnapshotWithIdeas();
    const first = snapshot.ideas![0]!;
    const story = { id: '1', title: 'S', status: 'done', sprint: 'S1', doneOn: '2026-13-45' };
    const idea = { ...first, date: '12.12.2026', stories: [story] };
    const report = buildReport([
      { pathKey: 'c:/dev/kingdom', name: 'K', sensitive: false, snapshot: { ...snapshot, ideas: [idea], lastRelease: { version: '1.0.0', date: 'soon' } } },
    ]);
    const project = report.projects[0]!;
    expect(project.ideas![0]!.date).toBeNull();
    expect(project.ideas![0]!.stories[0]!.doneOn).toBeNull();
    expect(project.lastRelease).toEqual({ version: '1.0.0', date: null });
    expect(checkBridgeReport(report).ok).toBe(true);
  });

  it('sends a sprint\'s and a release\'s clock time, so the court tells a sprint done after a release of the same day', () => {
    const snapshot = kingdomSnapshotWithIdeas();
    const first = snapshot.ideas![0]!;
    const story = { id: '1', title: 'S', status: 'done', sprint: 'S1', doneOn: '2026-12-13T14:37' };
    const report = buildReport([
      { pathKey: 'c:/dev/kingdom', name: 'K', sensitive: false, snapshot: { ...snapshot, ideas: [{ ...first, stories: [story] }], lastRelease: { version: '0.25.0', date: '2026-12-13T10:31' } } },
    ]);
    const project = report.projects[0]!;
    expect(project.ideas![0]!.stories[0]!.doneOn).toBe('2026-12-13T14:37');
    expect(project.lastRelease).toEqual({ version: '0.25.0', date: '2026-12-13T10:31' });
    expect(checkBridgeReport(report).ok).toBe(true);
  });

  it('leaves ideas out when a project holds none', () => {
    expect(buildReport(sources()).projects[0]).not.toHaveProperty('ideas');
  });

  it('the contract file is byte for byte the one the Kingdom keeps', () => {
    const text = readFileSync(new URL('../../src/core/bridge/contract.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    expect(createHash('sha256').update(text).digest('hex')).toBe('f0be3b38c499507e0f1727cd8c40d77f4e390bb6724ee2e89e666c6b1da981b2');
  });

  it('keeps long and empty texts inside the contract', () => {
    const snapshot = kingdomSnapshot();
    snapshot.stories[0]!.title = 'x'.repeat(500);
    snapshot.stories.push({ ...snapshot.stories[0]!, title: '   ' });
    const report = buildReport([{ pathKey: 'a', name: 'a'.repeat(300), sensitive: false, snapshot }]);
    expect(checkBridgeReport(report).ok).toBe(true);
    expect([...report.projects[0]!.stories[0]!.title]).toHaveLength(200);
    expect(report.projects[0]!.stories[1]!.title).toBe('-');
  });

  it('names two projects of one folder name apart, and keeps a name stable', () => {
    const keys = bridgeKeys([
      { pathKey: 'c:/a/app', name: 'app' },
      { pathKey: 'c:/b/app', name: 'app' },
      { pathKey: 'c:/c/solo', name: 'Solo' },
    ]);
    expect(keys.get('c:/c/solo')).toBe('solo');
    expect(keys.get('c:/a/app')).toMatch(/^app-[0-9a-f]{6}$/);
    expect(keys.get('c:/a/app')).not.toBe(keys.get('c:/b/app'));
    expect(bridgeKeys([{ pathKey: 'c:/a/app', name: 'app' }, { pathKey: 'c:/b/app', name: 'app' }]).get('c:/a/app')).toBe(keys.get('c:/a/app'));
  });

  it('counts a change as any difference in the fields except the time of reading', () => {
    const before = buildReport(sources());
    const later = buildReport(sources());
    later.projects[0]!.readAt = '2027-01-01T00:00:00.000Z';
    expect(reportFingerprint(later)).toBe(reportFingerprint(before));
    later.projects[0]!.techDebt += 1;
    expect(reportFingerprint(later)).not.toBe(reportFingerprint(before));
  });
});

describe('the court\'s address', () => {
  it('keeps the origin of a plain http(s) address and nothing else', () => {
    expect(parseCourtAddress(' https://kingdom.lan:8420/ ')).toBe('https://kingdom.lan:8420');
    expect(parseCourtAddress('http://192.168.1.5:8420')).toBe('http://192.168.1.5:8420');
    expect(reportUrl('https://kingdom.lan:8420')).toBe('https://kingdom.lan:8420/api/bridge/report');
  });

  it.each(['', 'kingdom.lan', 'ftp://kingdom.lan', 'https://user:pw@kingdom.lan', 'https://kingdom.lan/path', 'https://kingdom.lan/?a=1', 'https://kingdom.lan/#x', 'file:///c:/x'])(
    'refuses %j',
    (text) => {
      expect(parseCourtAddress(text)).toBeNull();
    },
  );
});
