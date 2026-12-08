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
  /** Set when reading the project failed. */
  error: string | null;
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
}

/** A fresh read of one project folder. */
export interface ProjectDetail {
  project: RepoProject;
  /** Null without ai-scrum. */
  detail: ProjectScrumDetail | null;
}
