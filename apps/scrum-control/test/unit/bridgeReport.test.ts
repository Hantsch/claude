/**
 * The bridge's report (AC5-AC7): built by a pure function from fixture snapshots, equal to the
 * Kingdom's example payload, holding only the contract's fields and only the ticked projects.
 * The example files in `test/fixtures/bridge/` are copies; the Kingdom's `packages/shared/src/bridge`
 * is the source of truth.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCourtAddress, reportUrl } from '../../src/core/bridge/address.ts';
import { BRIDGE_CONTRACT_VERSION, checkBridgeReport } from '../../src/core/bridge/contract.ts';
import { bridgeKeys, buildReport, reportFingerprint, type BridgeSource } from '../../src/core/bridge/report.ts';
import type { Snapshot } from '../../src/core/scrum/parser.ts';
import { kingdomSnapshot, notesSnapshot, SECRET_PATH, SECRET_TEXT } from '../fixtures/bridge/snapshots.ts';

const example = (name: string): unknown => JSON.parse(readFileSync(new URL(`../fixtures/bridge/${name}`, import.meta.url), 'utf8'));

const sources = (): BridgeSource[] => [
  { pathKey: 'c:/dev/kingdom', name: 'T&T Kingdom', sensitive: false, snapshot: kingdomSnapshot() },
  { pathKey: 'c:/dev/notes', name: 'Private notes', sensitive: true, snapshot: notesSnapshot() },
];

const PROJECT_FIELDS = ['key', 'name', 'sensitive', 'stage', 'milestone', 'sprints', 'stories', 'cards', 'techDebt', 'release', 'readAt'];

describe('buildReport', () => {
  it('builds the Kingdom\'s example payload from fixture projects (AC5)', () => {
    expect(buildReport(sources())).toEqual(example('report.json'));
  });

  it('fits the contract, and the contract\'s own checks still tell the good example from the bad one', () => {
    expect(checkBridgeReport(buildReport(sources())).ok).toBe(true);
    expect(checkBridgeReport(example('report.json')).ok).toBe(true);
    expect(checkBridgeReport(example('report-with-intake.json')).ok).toBe(true);
    expect(checkBridgeReport(example('report-bad.json')).ok).toBe(false);
    expect(buildReport([]).contract).toBe(BRIDGE_CONTRACT_VERSION);
  });

  it('holds only the contract\'s fields: no path, no code, no story text, no session data (AC6)', () => {
    const report = buildReport(sources());
    for (const project of report.projects) {
      expect(Object.keys(project).sort()).toEqual([...PROJECT_FIELDS].sort());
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
    const item = (id: string, status: string, story: string | null) => ({ id, path: `docs/intake/${id}.md`, title: `T ${id}`, status, source: 'Kingdom', created: null, story, rank: null, text: SECRET_TEXT });
    const snapshot = { ...kingdomSnapshot(), intakeKnown: true, intakeFolder: 'docs/intake', intake: [item('o1', 'open', null), item('t1', 'taken', '620'), item('d1', 'dropped', null)] } as unknown as Snapshot;
    const report = buildReport([{ pathKey: 'a', name: 'kingdom', sensitive: false, snapshot }]);
    expect(report.projects[0]!.intake).toEqual([
      { id: 't1', status: 'taken', story: '620' },
      { id: 'd1', status: 'dropped', story: null },
      { id: 'o1', status: 'open', story: null },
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
    expect('intake' in buildReport(sources()).projects[0]!).toBe(false);
    const known = { ...kingdomSnapshot(), intakeKnown: true, intake: [] } as unknown as Snapshot;
    expect(buildReport([{ pathKey: 'a', name: 'kingdom', sensitive: false, snapshot: known }]).projects[0]!.intake).toEqual([]);
  });

  it('keeps long and empty texts inside the contract', () => {
    const snapshot = kingdomSnapshot();
    snapshot.stories[0]!.title = 'x'.repeat(500);
    snapshot.stories[1]!.title = '   ';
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
