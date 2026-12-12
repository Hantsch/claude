/**
 * The view models of the repository: the projects found under the configured development
 * folders and the detail of one of them. Type-only, so the renderer's TS project may import
 * it (`tsconfig.web.json`); everything that reads the disk lives next to it in `core/repository`.
 */

import type { ProjectScrumSummary } from '../scrum/types.ts';

/** One project folder found in a repository root (or opened from elsewhere). */
export interface RepoProject {
  /** `normalizePathKey(path)`: the same id space as `ProjectView.key`. */
  key: string;
  path: string;
  /** Folder name. */
  name: string;
  /** The repository root it was found under; '' for a project outside every root. */
  root: string;
  /** The folder between root and project; '' when the project sits directly under the root. */
  group: string;
  hasGit: boolean;
  /** The checked-out branch, from `.git/HEAD`; null when detached or unknown. */
  branch: string | null;
  hasScrum: boolean;
  /** The project's ai-scrum state; null without ai-scrum or when it could not be read. */
  scrum: ProjectScrumSummary | null;
  /** What its ai-scrum files weigh; null without ai-scrum or before they were measured. */
  storage: StorageSummary | null;
  /** Set when reading the project failed. */
  error: string | null;
}

// --- Storage and cleanup (CONCEPT §14) ---

/** ai-scrum's folders in a project: the requirements, the sprints, the cards, the prototypes. */
export type StorageKind = 'stories' | 'sprints' | 'cards' | 'prototypes';

export interface StoragePerKind {
  kind: StorageKind;
  files: number;
  bytes: number;
  /** The part that is history: what a cleanup may remove. */
  historyFiles: number;
  historyBytes: number;
}

/** What a project's ai-scrum files weigh. */
export interface StorageSummary {
  files: number;
  bytes: number;
  historyFiles: number;
  historyBytes: number;
  groups: StoragePerKind[];
  /** When the folders were measured (ms). */
  measuredAt: number;
}

/** One thing a cleanup removes as a whole: a finished story's file, a finished sprint's attachments, a closed card, a prototype. */
export interface CleanupItem {
  kind: StorageKind;
  /** `042`, `S12`, `A007`, `settings`. */
  id: string;
  title: string;
  files: number;
  bytes: number;
  /** When its newest file was last written (ms). */
  at: number;
}

export interface CleanupPlan {
  items: CleanupItem[];
  /** Why nothing may be removed right now; null when a cleanup may run. */
  blocked: string | null;
  /** Where removed files go on this machine: `Recycle Bin`, `Trash`. */
  bin: string;
}

/** What the owner chose to remove: the kinds, and only items untouched for this many days (0 = any age). */
export interface CleanupRequest {
  kinds: StorageKind[];
  olderThanDays: number;
}

export interface CleanupResult {
  ok: boolean;
  /** Human-readable outcome, shown verbatim. */
  message: string;
  /** Items moved to the bin, and their size. */
  removed: number;
  bytes: number;
}

// --- A story in full (CONCEPT §6) ---

/** The parser's `StoryBlock`, repeated because this file is compiled for the renderer; `story.ts` assigns one to the other. */
export interface StoryBlockView {
  kind: 'text' | 'item' | 'code' | 'heading';
  /** Inline markdown kept: code spans, bold, links. */
  text: string;
  depth: number;
  isChecked: boolean | null;
  /** `AC1`, `D2`: what a criterion or a deliverable starts with. */
  label: string | null;
  isOrdered: boolean;
}

export type StorySectionKind =
  | 'requirement'
  | 'criteria'
  | 'questions'
  | 'decisions'
  | 'plan'
  | 'deliverables'
  | 'hints'
  | 'tests'
  | 'done'
  | 'other';

export interface StorySectionView {
  key: StorySectionKind;
  title: string;
  blocks: StoryBlockView[];
}

export interface PrototypePageView {
  /** The page's `<title>`, else its file name. */
  title: string;
  /** The file, from the project root. */
  path: string;
  /** Where the window loads it from: `scrum-proto://<token>/<page>`, served by main, read-only. */
  url: string;
}

/** A link out of a prototype that was not followed (CONCEPT §13). */
export interface PrototypeRefusal {
  /** Where the link pointed: its host, or its scheme when it has none. Only shown as text. */
  link: string;
  /** The page the frame was created on: the address the window gave it, which names the frame. */
  entry: string;
  /** The prototype page the frame showed when the link was used. */
  back: string;
}

/** A design prototype linked to a story. */
export interface PrototypeView {
  id: string;
  title: string;
  /** The record's status, as written; null without one. */
  status: string | null;
  /** The folder or file, from the project root. */
  path: string;
  /** Its pages, the entry first; empty for a prototype that is only described. */
  pages: PrototypePageView[];
  /** The record's file from the project root, and its text as sections; null without a record. */
  doc: { path: string; sections: StorySectionView[] } | null;
  /** The stories its record names. */
  stories: string[];
}

/** One story, read fresh for its page. */
export interface StoryPageView {
  id: string;
  title: string;
  status: string;
  kind: string;
  created: string | null;
  /** The file from the project root; null when it was cleaned up and only the index knows the story. */
  path: string | null;
  /** The file is in `done/`. */
  isFiled: boolean;
  /** From its line in `done/INDEX.md`. */
  sprint: string | null;
  result: string | null;
  criteriaDone: number;
  criteriaTotal: number;
  deliverablesDone: number;
  deliverablesTotal: number;
  changeType: string | null;
  commit: string | null;
  sections: StorySectionView[];
  prototypes: PrototypeView[];
}

/** A finished story, from `done/INDEX.md`. */
export interface DoneStoryView {
  id: string;
  title: string;
  sprint: string | null;
  result: string;
  /** Its full text is still on disk. */
  hasFile: boolean;
}

/** A folder worth adding as a repository root, offered while none is configured. */
export interface RootSuggestion {
  path: string;
  projectCount: number;
}

/** Everything the UI needs of the repository. Structured-clone safe. */
export interface RepoState {
  /** The configured roots, as in the settings. */
  roots: string[];
  /** Offered while `roots` is empty: folders the active projects live in. */
  suggestions: RootSuggestion[];
  projects: RepoProject[];
  /** A refresh is running. */
  scanning: boolean;
  /** When the last refresh ended (ms); null before the first. */
  scannedAt: number | null;
  /** Roots that could not be read. */
  errors: { root: string; message: string }[];
}

/** Where a milestone stands on the roadmap. */
export type MilestoneState = 'done' | 'current' | 'planned';

/** Where a sprint stands. */
export type SprintState = 'planned' | 'running' | 'done';

export interface MilestoneView {
  id: string;
  name: string;
  status: string;
  state: MilestoneState;
  /** Ids of the sprints the roadmap assigns to the milestone. */
  sprints: string[];
  note: string;
}

export interface SprintView {
  id: string;
  title: string;
  status: string;
  state: SprintState;
  /** Id of the milestone the sprint belongs to; '' when none. */
  milestone: string;
  stories: { id: string; title: string; isDone: boolean }[];
  storiesDone: number;
  storiesTotal: number;
}

export interface StoryView {
  id: string;
  title: string;
  /** As written in the story file: draft, ready, in-progress, blocked, ... */
  status: string;
  /** `debt` or `feature`. */
  kind: string;
  deliverablesDone: number;
  deliverablesTotal: number;
  /** The sprint outside done/ that lists the story; null = not assigned to a sprint. */
  sprintId: string | null;
  sprintState: SprintState | null;
}

/** An idea waiting in the project's intake: not yet taken into a story, not dropped. */
export interface IntakeView {
  id: string;
  title: string;
  /** Where it came from, as the file says (`Kingdom, the King`). */
  source: string;
  /** The date the file gives, null without one. */
  created: string | null;
  /** `open` while it waits; `taken` once stories came of it. Dropped ideas never appear. */
  status: 'open' | 'taken';
  /** The stories of a taken idea; empty for an open one. */
  stories: IntakeStoryView[];
  /** The last release's version once the idea has stories and every one of them is released, else null. */
  releasedIn: string | null;
}

/** One story of a taken idea. */
export interface IntakeStoryView {
  id: string;
  title: string;
  status: string;
  sprint: string | null;
  released: boolean;
}

/** What the project page shows of a project's ai-scrum state. */
export interface ProjectScrumDetail {
  stage: { name: string; isDefault: boolean };
  phase: string | null;
  /** In roadmap order. */
  milestones: MilestoneView[];
  /** The sprints outside done/. */
  sprints: SprintView[];
  sprintsDone: number;
  /** The open stories. */
  stories: StoryView[];
  storiesDone: number;
  openTopics: string[];
  /** The open and taken intake items, in the court's order (the parser's). */
  intake: IntakeView[];
}

/** A fresh read of one project folder. */
export interface ProjectDetail {
  project: RepoProject;
  /** Null without ai-scrum. */
  detail: ProjectScrumDetail | null;
}
