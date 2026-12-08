/**
 * What needs the owner right now, as one number (the taskbar overlay): the open cards that hold
 * work and are not snoozed with "Later", over every known project counted once, plus the active
 * projects that need attention. Pure.
 */

import type { RepoProject } from '../repository/types.ts';
import type { ProjectScrumSummary } from '../scrum/types.ts';
import type { ProjectView } from './types.ts';

export interface NeedsYouInput {
  active: readonly ProjectView[];
  repo: readonly RepoProject[];
  /** True when the card is snoozed with "Later" right now. */
  isSnoozed: (projectKey: string, cardId: string) => boolean;
}

export function needsYouCount(input: NeedsYouInput): number {
  // One summary per project key; the active project's is the watched one and wins.
  const scrums = new Map<string, ProjectScrumSummary | null>();
  for (const project of input.repo) scrums.set(project.key, project.scrum);
  for (const project of input.active) scrums.set(project.key, project.scrum);

  let count = 0;
  for (const [key, scrum] of scrums) {
    for (const card of scrum?.cards ?? []) {
      if (card.status === 'open' && card.holds !== null && !input.isSnoozed(key, card.id)) count += 1;
    }
  }
  for (const project of input.active) if (project.needsAttention) count += 1;
  return count;
}
