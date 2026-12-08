/** The stories and the sprints of the project page: which story is in a sprint, which is not. */

import { useState } from 'react';
import type { ProjectScrumDetail } from '../../../core/repository/types.ts';
import {
  STORY_FILTERS,
  filterStories,
  sprintTone,
  storyCounts,
  storyTone,
  type StoryFilter,
} from '../../lib/repoModel.ts';
import { Chip } from '../ui/Chip.tsx';
import { Progress } from '../ui/Progress.tsx';
import { Section } from './PageSections.tsx';
import { SkeletonLines } from './RoadmapSection.tsx';

/** The filter the page was left on, for the session. */
let rememberedStoryFilter: StoryFilter = 'all';

export function StoriesSection({
  detail,
  loading,
}: {
  detail: ProjectScrumDetail | null;
  loading: boolean;
}): React.JSX.Element {
  const [filter, setFilterState] = useState<StoryFilter>(rememberedStoryFilter);
  const setFilter = (next: StoryFilter): void => {
    rememberedStoryFilter = next;
    setFilterState(next);
  };
  const stories = detail?.stories ?? [];
  const counts = storyCounts(stories);
  const shown = filterStories(stories, filter);

  return (
    <Section
      title="Stories"
      className="rp-stories"
      aside={
        detail !== null && stories.length > 0 ? (
          <div className="seg" role="group" aria-label="Filter stories">
            {STORY_FILTERS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={filter === entry.id ? 'on' : ''}
                aria-pressed={filter === entry.id}
                onClick={() => setFilter(entry.id)}
              >
                {entry.label} <span className="rp-count tabular">{counts[entry.id]}</span>
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      {detail === null ? (
        loading ? (
          <SkeletonLines count={6} />
        ) : (
          <p className="rp-quiet">The stories could not be read.</p>
        )
      ) : stories.length === 0 ? (
        <p className="rp-quiet">No open stories.</p>
      ) : shown.length === 0 ? (
        <p className="rp-quiet">{filter === 'unassigned' ? 'Every open story is in a sprint.' : 'No open story is in a sprint.'}</p>
      ) : (
        <div className="rp-table" role="table" aria-label="Open stories">
          <div className="rp-tr rp-th" role="row">
            <span role="columnheader">Story</span>
            <span role="columnheader">Title</span>
            <span role="columnheader">Status</span>
            <span role="columnheader">Kind</span>
            <span role="columnheader">Deliverables</span>
            <span role="columnheader">Sprint</span>
          </div>
          {shown.map((story) => (
            <div key={story.id} className="rp-tr" role="row">
              <span className="rp-id mono" role="cell">
                {story.id}
              </span>
              <span className="ellipsis" role="cell" title={story.title}>
                {story.title}
              </span>
              <span role="cell">
                <Chip tone={storyTone(story.status)}>{story.status}</Chip>
              </span>
              <span className={`rp-faint${story.kind === 'debt' ? ' rp-debt' : ''}`} role="cell">
                {story.kind}
              </span>
              <span className="rp-deliv tabular" role="cell">
                {story.deliverablesTotal > 0 ? (
                  <>
                    <Progress
                      value={story.deliverablesDone}
                      max={story.deliverablesTotal}
                      tone={story.deliverablesDone >= story.deliverablesTotal ? 'ok' : undefined}
                    />
                    <span>
                      {story.deliverablesDone}/{story.deliverablesTotal}
                    </span>
                  </>
                ) : (
                  <span className="rp-faint">-</span>
                )}
              </span>
              <span role="cell">
                {story.sprintId === null ? (
                  <Chip tone="warn" title="Not in any sprint">
                    unassigned
                  </Chip>
                ) : (
                  <Chip tone={sprintTone(story.sprintState ?? 'planned')} title={`${story.sprintId}, ${story.sprintState ?? 'planned'}`}>
                    {story.sprintId}
                  </Chip>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      {detail !== null && detail.storiesDone > 0 && <p className="rp-sectionfoot rp-faint">+ {detail.storiesDone} done</p>}
    </Section>
  );
}

export function SprintsSection({ detail, loading }: { detail: ProjectScrumDetail | null; loading: boolean }): React.JSX.Element {
  const sprints = detail?.sprints ?? [];
  return (
    <Section title="Sprints" className="rp-sprints" aside={detail !== null && sprints.length > 0 ? <span className="pill">{sprints.length}</span> : undefined}>
      {detail === null ? (
        loading ? (
          <SkeletonLines count={3} />
        ) : (
          <p className="rp-quiet">The sprints could not be read.</p>
        )
      ) : sprints.length === 0 ? (
        <p className="rp-quiet">No sprint is planned or running.</p>
      ) : (
        <ul className="rp-sprint-list">
          {sprints.map((sprint) => (
            <li key={sprint.id} className="rp-sprint">
              <span className="rp-sprint-head">
                <span className="mono rp-id">{sprint.id}</span>
                <span className="ellipsis" title={sprint.title}>
                  {sprint.title}
                </span>
                <Chip tone={sprintTone(sprint.state)}>{sprint.state}</Chip>
              </span>
              <span className="rp-sprint-meta">
                {sprint.milestone !== '' && <span className="rp-mini mono" title={sprint.milestone}>{sprint.milestone.split(/\s/)[0]}</span>}
                <span className="rp-faint tabular">
                  {sprint.storiesDone}/{sprint.storiesTotal} stories
                </span>
              </span>
              {sprint.stories.length > 0 && (
                <span className="rp-ms-sprints">
                  {sprint.stories.map((story) => (
                    <span key={story.id} className={`rp-mini mono${story.isDone ? ' done' : ''}`} title={story.title}>
                      {story.id}
                    </span>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {detail !== null && detail.sprintsDone > 0 && <p className="rp-sectionfoot rp-faint">+ {detail.sprintsDone} done</p>}
    </Section>
  );
}
