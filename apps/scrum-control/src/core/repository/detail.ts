/**
 * The project page's ai-scrum detail: one `Snapshot` of the one parser turned into the plain
 * view models of `types.ts`. Pure; every array is a copy because the result crosses IPC.
 */

import { currentMilestone, isDone, isRunning } from '../scrum/parser.ts';
import type { Snapshot } from '../scrum/parser.ts';
import { isStoryReleased } from '../bridge/contract.ts';
import type { IntakeView, ProjectScrumDetail, SprintState, SprintView } from './types.ts';

function sprintState(status: string): SprintState {
  if (isRunning(status)) return 'running';
  if (isDone(status)) return 'done';
  return 'planned';
}

export function projectDetail(snapshot: Snapshot): ProjectScrumDetail {
  const current = currentMilestone(snapshot);

  const sprints: SprintView[] = snapshot.sprints.map((sprint) => {
    const stories = sprint.stories.map((s) => ({ id: s.id, title: s.title, isDone: s.isDone }));
    return {
      id: sprint.id,
      title: sprint.title,
      status: sprint.status,
      state: sprintState(sprint.status),
      milestone: sprint.milestone,
      stories,
      storiesDone: stories.filter((s) => s.isDone).length,
      storiesTotal: stories.length,
    };
  });

  // The sprint that lists a story: one that is not done wins over one that is.
  const sprintOf = new Map<string, SprintView>();
  for (const sprint of sprints) {
    for (const story of sprint.stories) {
      const known = sprintOf.get(story.id);
      if (known === undefined || (known.state === 'done' && sprint.state !== 'done')) {
        sprintOf.set(story.id, sprint);
      }
    }
  }

  return {
    stage: { name: snapshot.stage.name, isDefault: snapshot.stage.isDefault },
    phase: snapshot.phase,
    milestones: snapshot.milestones.map((m) => ({
      id: m.id,
      name: m.name,
      status: m.status,
      state: isDone(m.status) ? 'done' : current !== null && current.id === m.id ? 'current' : 'planned',
      sprints: [...m.sprints],
      note: m.note,
    })),
    sprints,
    sprintsDone: snapshot.doneSprints,
    stories: snapshot.stories
      .filter((s) => !isDone(s.status))
      .map((s) => {
        const sprint = sprintOf.get(s.id);
        return {
          id: s.id,
          title: s.title,
          status: s.status,
          kind: s.kind,
          deliverablesDone: s.deliverablesDone,
          deliverablesTotal: s.deliverablesTotal,
          sprintId: sprint?.id ?? null,
          sprintState: sprint?.state ?? null,
        };
      }),
    storiesDone: snapshot.doneStories,
    openTopics: [...snapshot.openTopics],
    intake: snapshot.intake
      .flatMap((item): IntakeView[] => {
        if (item.status === 'dropped') return [];
        const stories = item.stories.map((s) => ({
          id: s.id,
          title: s.title,
          status: s.status,
          sprint: s.sprint,
          released: isStoryReleased(s, snapshot.lastRelease),
        }));
        const allReleased = stories.length > 0 && stories.every((s) => s.released);
        return [
          {
            id: item.id,
            title: item.title,
            source: item.source,
            created: item.created,
            status: item.status,
            stories,
            releasedIn: allReleased ? (snapshot.lastRelease?.version ?? null) : null,
          },
        ];
      }),
  };
}
