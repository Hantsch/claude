/**
 * The story page's layout (CONCEPT §6) and the figures of the storage section and its cleanup
 * dialog (CONCEPT §14): pure functions over what main sent. The page only places the result.
 */

import { selectCleanup } from '../../core/repository/cleanupSelect.ts';
import type {
  CleanupItem,
  StorageKind,
  StorageSummary,
  StoryBlockView,
  StoryPageView,
  StorySectionKind,
  StorySectionView,
} from '../../shared/ipc.ts';
import { formatBytes } from './format.ts';

/** A list item of a section with what hangs under it. */
export interface StoryRow {
  block: StoryBlockView;
  /** Nested items and code that belong to the item. */
  details: StoryBlockView[];
  /** Criteria only: the lines of the test mapping that name this criterion. */
  tests: StoryRow[];
}

/** A section as rows: its list items grouped, everything else (a paragraph, a heading) as a note between them. */
export type SectionEntry = { type: 'row'; row: StoryRow } | { type: 'note'; block: StoryBlockView };

export interface StoryLayout {
  /** The wide column, in reading order. */
  main: StoryPart[];
  /** The narrow column: what frames the work rather than being it. */
  side: StoryPart[];
}

export interface StoryPart {
  key: StorySectionKind;
  title: string;
  entries: SectionEntry[];
  /** For a checklist: how many of its rows are ticked, out of those that have a box. */
  done: number;
  total: number;
}

const SIDE: ReadonlySet<StorySectionKind> = new Set(['questions', 'decisions', 'hints']);

/** Groups a section's blocks: a top-level item takes the nested items and the code that follow it. */
export function sectionEntries(blocks: readonly StoryBlockView[]): SectionEntry[] {
  const out: SectionEntry[] = [];
  let open: StoryRow | null = null;
  for (const block of blocks) {
    if (block.kind === 'item' && block.depth === 0) {
      open = { block, details: [], tests: [] };
      out.push({ type: 'row', row: open });
    } else if (open !== null && (block.kind === 'code' || (block.kind === 'item' && block.depth > 0))) {
      open.details.push(block);
    } else {
      open = null;
      out.push({ type: 'note', block });
    }
  }
  return out;
}

const rowsOf = (entries: readonly SectionEntry[]): StoryRow[] =>
  entries.flatMap((entry) => (entry.type === 'row' ? [entry.row] : []));

function part(section: StorySectionView, entries: SectionEntry[]): StoryPart {
  const boxed = rowsOf(entries).filter((row) => row.block.isChecked !== null);
  return {
    key: section.key,
    title: section.title,
    entries,
    done: boxed.filter((row) => row.block.isChecked === true).length,
    total: boxed.length,
  };
}

/**
 * The story as two columns. A line of the test mapping that names a criterion (`AC2 -> ...`)
 * moves under that criterion; the "Acceptance Tests" section keeps only what names none.
 */
export function storyLayout(story: Pick<StoryPageView, 'sections'>): StoryLayout {
  const criteria = new Map<string, StoryRow>();
  const parts = story.sections.map((section) => {
    const entries = sectionEntries(section.blocks);
    if (section.key === 'criteria') {
      for (const row of rowsOf(entries)) if (row.block.label !== null && !criteria.has(row.block.label)) criteria.set(row.block.label, row);
    }
    return { section, entries };
  });
  const main: StoryPart[] = [];
  const side: StoryPart[] = [];
  for (const { section, entries } of parts) {
    let kept = entries;
    if (section.key === 'tests') {
      kept = entries.filter((entry) => {
        const target = entry.type === 'row' && entry.row.block.label !== null ? criteria.get(entry.row.block.label) : undefined;
        if (entry.type !== 'row' || target === undefined) return true;
        target.tests.push(entry.row);
        return false;
      });
    }
    if (kept.length === 0) continue;
    (SIDE.has(section.key) ? side : main).push(part(section, kept));
  }
  return { main, side };
}

// --- Storage and cleanup ---

export const STORAGE_LABEL: Record<StorageKind, string> = {
  stories: 'Stories',
  sprints: 'Sprints',
  cards: 'Cards',
  prototypes: 'Prototypes',
};

/** One item of a kind, as the cleanup list names it. */
export const ITEM_LABEL: Record<StorageKind, string> = {
  stories: 'story',
  sprints: 'sprint',
  cards: 'card',
  prototypes: 'prototype',
};

/** What a kind's history is, in the words of the dialog. */
export const HISTORY_LABEL: Record<StorageKind, string> = {
  stories: 'Finished stories',
  sprints: 'Finished sprints: trail, review, test plan, logs',
  cards: 'Closed cards',
  prototypes: 'Prototypes of finished stories',
};

/** What stays behind when a kind's history goes. */
export const KEPT_LABEL: Record<StorageKind, string> = {
  stories: 'Each keeps its line in done/INDEX.md.',
  sprints: 'Each keeps its sprint.md; the newest finished sprint stays whole.',
  cards: 'The newest one stays, so the numbering goes on.',
  prototypes: 'Only those whose stories are all done, or that were stopped.',
};

export interface StorageRow {
  kind: StorageKind;
  label: string;
  size: string;
  files: number;
  /** Share of the largest kind, 0..100: the bar's length. */
  percent: number;
  /** Share of this kind that is history, 0..100: the bar's second tone. */
  historyPercent: number;
  history: string | null;
}

export function storageRows(storage: StorageSummary): StorageRow[] {
  const largest = Math.max(1, ...storage.groups.map((group) => group.bytes));
  return storage.groups
    .filter((group) => group.files > 0)
    .map((group) => ({
      kind: group.kind,
      label: STORAGE_LABEL[group.kind],
      size: formatBytes(group.bytes),
      files: group.files,
      percent: Math.max(2, Math.round((group.bytes / largest) * 100)),
      historyPercent: group.bytes > 0 ? Math.round((group.historyBytes / group.bytes) * 100) : 0,
      history: group.historyBytes > 0 ? formatBytes(group.historyBytes) : null,
    }));
}

export const AGE_LABEL: Record<number, string> = {
  0: 'Any age',
  30: 'Older than 30 days',
  90: 'Older than 90 days',
  180: 'Older than 6 months',
  365: 'Older than a year',
};

export interface CleanupChoice {
  kinds: readonly StorageKind[];
  olderThanDays: number;
}

export interface CleanupPreview {
  /** What the choice would remove, largest first. */
  items: CleanupItem[];
  bytes: number;
  files: number;
  /** Per kind, at the chosen age: how many items and bytes there are to take, chosen or not. */
  perKind: Record<StorageKind, { items: number; bytes: number }>;
}

export function cleanupPreview(items: readonly CleanupItem[], choice: CleanupChoice, now: number): CleanupPreview {
  const kinds: StorageKind[] = ['stories', 'sprints', 'cards', 'prototypes'];
  const aged = selectCleanup(items, { kinds, olderThanDays: choice.olderThanDays }, now);
  const perKind = Object.fromEntries(kinds.map((kind) => [kind, { items: 0, bytes: 0 }])) as CleanupPreview['perKind'];
  for (const item of aged) {
    perKind[item.kind].items += 1;
    perKind[item.kind].bytes += item.bytes;
  }
  const chosen = aged.filter((item) => choice.kinds.includes(item.kind)).sort((a, b) => b.bytes - a.bytes);
  return {
    items: chosen,
    bytes: chosen.reduce((sum, item) => sum + item.bytes, 0),
    files: chosen.reduce((sum, item) => sum + item.files, 0),
    perKind,
  };
}
