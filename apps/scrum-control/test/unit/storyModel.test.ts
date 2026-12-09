/**
 * The story page's layout and the storage figures (CONCEPT §6, §13): pure functions over what
 * main sends, so the page and the cleanup dialog only place a result.
 */

import { describe, expect, it } from 'vitest';
import type { CleanupItem, StorageSummary, StoryBlockView, StorySectionView } from '../../src/shared/ipc.ts';
import { formatBytes } from '../../src/renderer/lib/format.ts';
import { hubProjects, hubSubtitle, storageText } from '../../src/renderer/lib/repoModel.ts';
import { cleanupPreview, sectionEntries, storageRows, storyLayout } from '../../src/renderer/lib/storyModel.ts';

const block = (over: Partial<StoryBlockView> & { text: string }): StoryBlockView => ({
  kind: 'item',
  depth: 0,
  isChecked: null,
  label: null,
  isOrdered: false,
  ...over,
});

const section = (key: StorySectionView['key'], title: string, blocks: StoryBlockView[]): StorySectionView => ({ key, title, blocks });

describe('story layout', () => {
  it('groups an item with its nested points and code; a paragraph or heading between items is a note', () => {
    const entries = sectionEntries([
      block({ kind: 'text', text: 'Intro.' }),
      block({ text: 'one', label: 'D1' }),
      block({ text: 'part', depth: 1 }),
      block({ kind: 'code', text: 'x()' }),
      block({ kind: 'text', text: 'Between.' }),
      block({ text: 'orphan part', depth: 1 }),
      block({ text: 'two', label: 'D2' }),
    ]);
    expect(entries.map((entry) => (entry.type === 'row' ? `row ${entry.row.block.text} +${entry.row.details.length}` : `note ${entry.block.text}`))).toEqual([
      'note Intro.',
      'row one +2',
      'note Between.',
      // A nested point with no item above it is not lost: it stands as a note.
      'note orphan part',
      'row two +0',
    ]);
  });

  it('puts the work on the left, the framing on the right, and each test under the criterion it proves', () => {
    const layout = storyLayout({
      sections: [
        section('requirement', 'Requirement', [block({ kind: 'text', text: 'Why.' })]),
        section('criteria', 'Acceptance Criteria', [
          block({ text: 'first', label: 'AC1', isChecked: true }),
          block({ text: 'second', label: 'AC2', isChecked: false }),
        ]),
        section('questions', 'Open Questions', [block({ text: 'Which?' })]),
        section('decisions', 'Decisions (Sprint)', [block({ text: 'This.', isOrdered: true })]),
        section('deliverables', 'Deliverables', [block({ text: 'the part', label: 'D1', isChecked: true })]),
        section('hints', 'Model Hints', [block({ text: 'default', label: 'D1' })]),
        section('tests', 'Acceptance Tests', [
          block({ text: 'unit a.test.ts', label: 'AC1' }),
          block({ text: 'e2e b.spec.ts', label: 'AC2' }),
          block({ text: 'detail', depth: 1 }),
          block({ text: 'no such criterion', label: 'AC9' }),
          block({ text: 'run the app once' }),
        ]),
      ],
    });
    expect(layout.main.map((part) => part.key)).toEqual(['requirement', 'criteria', 'deliverables', 'tests']);
    expect(layout.side.map((part) => part.key)).toEqual(['questions', 'decisions', 'hints']);

    const criteria = layout.main[1]!;
    expect([criteria.done, criteria.total]).toEqual([1, 2]);
    const rows = criteria.entries.flatMap((entry) => (entry.type === 'row' ? [entry.row] : []));
    expect(rows.map((row) => row.tests.map((test) => `${test.block.text} +${test.details.length}`))).toEqual([
      ['unit a.test.ts +0'],
      ['e2e b.spec.ts +1'],
    ]);
    // What names no criterion of the story stays in the tests section.
    expect(layout.main[3]!.entries.map((entry) => (entry.type === 'row' ? entry.row.block.text : ''))).toEqual([
      'no such criterion',
      'run the app once',
    ]);
    // A hint that names a deliverable is not a test: it stays where it is.
    expect(layout.side[2]!.entries).toHaveLength(1);
    // A section without boxes has no figure.
    expect([layout.side[1]!.done, layout.side[1]!.total]).toEqual([0, 0]);
  });

  it('drops the tests section when every line found its criterion', () => {
    const layout = storyLayout({
      sections: [
        section('criteria', 'Acceptance Criteria', [block({ text: 'first', label: 'AC1', isChecked: false })]),
        section('tests', 'Acceptance Tests', [block({ text: 'unit a.test.ts', label: 'AC1' })]),
      ],
    });
    expect(layout.main.map((part) => part.key)).toEqual(['criteria']);
    expect(layout.side).toEqual([]);
  });
});

const STORAGE: StorageSummary = {
  files: 520,
  bytes: 9_000_000,
  historyFiles: 400,
  historyBytes: 8_000_000,
  measuredAt: 0,
  groups: [
    { kind: 'stories', files: 350, bytes: 7_000_000, historyFiles: 330, historyBytes: 6_650_000 },
    { kind: 'sprints', files: 160, bytes: 1_750_000, historyFiles: 70, historyBytes: 1_350_000 },
    { kind: 'cards', files: 0, bytes: 0, historyFiles: 0, historyBytes: 0 },
    { kind: 'prototypes', files: 10, bytes: 250_000, historyFiles: 0, historyBytes: 0 },
  ],
};

describe('storage figures', () => {
  it('formats sizes the way a file manager does', () => {
    expect([0, 812, 1_000, 14_336, 7_700_000, 104_857_600, 1_288_490_189].map(formatBytes)).toEqual([
      '0 B',
      '812 B',
      '1 KB',
      '14 KB',
      '7.3 MB',
      '100 MB',
      '1.2 GB',
    ]);
  });

  it('has a row per folder that holds files: its bar against the largest, and the part that is history', () => {
    const rows = storageRows(STORAGE);
    expect(rows.map((row) => [row.kind, row.size, row.percent, row.historyPercent, row.history])).toEqual([
      ['stories', '6.7 MB', 100, 95, '6.3 MB'],
      ['sprints', '1.7 MB', 25, 77, '1.3 MB'],
      ['prototypes', '244 KB', 4, 0, null],
    ]);
  });

  it('gives a tile its size with what stands behind it, and the hub the sum once something was measured', () => {
    expect(storageText(null)).toBeNull();
    expect(storageText({ ...STORAGE, files: 0, bytes: 0 })).toBeNull();
    expect(storageText(STORAGE)).toEqual({
      short: '8.6 MB',
      long: 'ai-scrum files: 8.6 MB in 520 files, 7.6 MB of it history that can be cleaned up',
    });
    expect(storageText({ ...STORAGE, files: 1, historyBytes: 0 })?.long).toBe('ai-scrum files: 8.6 MB in 1 file');

    const repo = (name: string, storage: StorageSummary | null) => ({
      key: `c:/dev/${name}`,
      path: `c:\\dev\\${name}`,
      name,
      root: 'c:\\dev',
      group: '',
      hasGit: true,
      branch: 'main',
      hasScrum: true,
      scrum: null,
      storage,
      error: null,
    });
    const unmeasured = hubProjects([], [repo('a', null)]);
    expect(hubSubtitle(unmeasured, null, 0)).toBe('1 project in 1 folder');
    const measured = hubProjects([], [repo('a', STORAGE), repo('b', null), repo('c', STORAGE)]);
    expect(measured.map((project) => project.storage?.bytes ?? null)).toEqual([9_000_000, null, 9_000_000]);
    expect(hubSubtitle(measured, null, 0)).toBe('3 projects in 1 folder - ai-scrum files 17.2 MB');
  });
});

describe('cleanup preview', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const NOW = 400 * DAY;
  const item = (kind: CleanupItem['kind'], id: string, bytes: number, ageDays: number, files = 1): CleanupItem => ({
    kind,
    id,
    title: id,
    files,
    bytes,
    at: NOW - ageDays * DAY,
  });
  const ITEMS = [
    item('stories', '001', 20_000, 200),
    item('stories', '002', 30_000, 10),
    item('sprints', 'S01', 500_000, 100, 4),
    item('cards', 'A001', 1_000, 31),
    item('prototypes', 'old', 80_000, 5, 6),
  ];

  it('lists what the choice removes, largest first, and says per kind what there is at that age', () => {
    const preview = cleanupPreview(ITEMS, { kinds: ['stories', 'sprints'], olderThanDays: 30 }, NOW);
    expect(preview.items.map((entry) => entry.id)).toEqual(['S01', '001']);
    expect([preview.bytes, preview.files]).toEqual([520_000, 5]);
    // The counts beside the boxes cover every kind, ticked or not, so a box shows what ticking it adds.
    expect(preview.perKind).toEqual({
      stories: { items: 1, bytes: 20_000 },
      sprints: { items: 1, bytes: 500_000 },
      cards: { items: 1, bytes: 1_000 },
      prototypes: { items: 0, bytes: 0 },
    });
  });

  it('takes everything of the ticked kinds at any age, and nothing without a kind', () => {
    expect(cleanupPreview(ITEMS, { kinds: ['stories', 'prototypes'], olderThanDays: 0 }, NOW).items.map((entry) => entry.id)).toEqual(['old', '002', '001']);
    expect(cleanupPreview(ITEMS, { kinds: [], olderThanDays: 0 }, NOW)).toMatchObject({ items: [], bytes: 0, files: 0 });
    // Exactly as old as the limit counts as old enough.
    expect(cleanupPreview(ITEMS, { kinds: ['cards'], olderThanDays: 30 }, NOW - DAY).items.map((entry) => entry.id)).toEqual(['A001']);
    expect(cleanupPreview(ITEMS, { kinds: ['cards'], olderThanDays: 30 }, NOW - 2 * DAY).items).toEqual([]);
  });
});
