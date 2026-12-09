/**
 * The story page's view models (CONCEPT §6), the storage figures and the cleanup's selection
 * (CONCEPT §14): the one parser's shapes turned into the plain ones of `types.ts`. Pure; every
 * array is a copy because the result crosses IPC.
 */

import type { Footprint, FootprintItem, Prototype, Snapshot, StoryDetail, StorySection } from '../scrum/parser.ts';
import { isRunning } from '../scrum/parser.ts';
import type {
  CleanupItem,
  PrototypeView,
  StoragePerKind,
  StorageSummary,
  StoryPageView,
  StorySectionView,
} from './types.ts';

export function sectionViews(sections: readonly StorySection[]): StorySectionView[] {
  return sections.map((section) => ({
    key: section.key,
    title: section.title,
    blocks: section.blocks.map((block) => ({ ...block })),
  }));
}

export interface StoryViewInput {
  detail: StoryDetail;
  /** The text of each linked prototype's record as sections, by prototype id. */
  docs: ReadonlyMap<string, StorySection[]>;
  /** The address a page is loaded from; main builds it, the renderer never names a file. */
  urlOf: (pagePath: string) => string;
}

function prototypeView(proto: Prototype, input: StoryViewInput): PrototypeView {
  const sections = input.docs.get(proto.id);
  return {
    id: proto.id,
    title: proto.title,
    status: proto.status,
    path: proto.path,
    pages: proto.pages.map((page) => ({ title: page.title, path: page.path, url: input.urlOf(page.path) })),
    doc: proto.doc === null || sections === undefined ? null : { path: proto.doc, sections: sectionViews(sections) },
    stories: [...proto.stories],
  };
}

export function storyView(input: StoryViewInput): StoryPageView {
  const { detail } = input;
  return {
    id: detail.id,
    title: detail.title,
    status: detail.status,
    kind: detail.kind,
    created: detail.created,
    path: detail.path,
    isFiled: detail.isFiled,
    sprint: detail.sprint,
    result: detail.result,
    criteriaDone: detail.criteriaDone,
    criteriaTotal: detail.criteriaTotal,
    deliverablesDone: detail.deliverablesDone,
    deliverablesTotal: detail.deliverablesTotal,
    changeType: detail.changeType,
    commit: detail.commit,
    sections: sectionViews(detail.sections),
    prototypes: detail.prototypes.map((proto) => prototypeView(proto, input)),
  };
}

export function storageSummary(footprint: Footprint, measuredAt: number): StorageSummary {
  const groups: StoragePerKind[] = footprint.groups.map((group) => ({ ...group }));
  return {
    files: footprint.files,
    bytes: footprint.bytes,
    historyFiles: groups.reduce((sum, group) => sum + group.historyFiles, 0),
    historyBytes: groups.reduce((sum, group) => sum + group.historyBytes, 0),
    groups,
    measuredAt,
  };
}

export function cleanupItems(history: readonly FootprintItem[]): CleanupItem[] {
  return history.map((item) => ({
    kind: item.kind,
    id: item.id,
    title: item.title,
    files: item.files,
    bytes: item.bytes,
    at: item.at,
  }));
}

export { CLEANUP_AGES, selectCleanup } from './cleanupSelect.ts';

/**
 * Why a cleanup must wait: a sprint or a release check is at work in the project, and files it
 * just filed must not disappear under it (nor ride along in its commits). Null when nothing runs.
 */
export function cleanupBlocker(snapshot: Pick<Snapshot, 'sprints' | 'releasing' | 'release'>): string | null {
  const running = snapshot.sprints.find((sprint) => isRunning(sprint.status));
  if (running !== undefined) return `Sprint ${running.id} is running. Clean up when it is done.`;
  if (snapshot.releasing !== null || snapshot.release?.isRunning === true) {
    return 'A release check is running. Clean up when it is done.';
  }
  return null;
}
