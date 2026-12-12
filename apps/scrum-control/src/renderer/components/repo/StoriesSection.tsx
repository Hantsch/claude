/**
 * The stories and the next sprints of the project page: which story is in a sprint, which is
 * not, and what is planned after the sprint that runs.
 */

import { useEffect, useMemo, useState } from 'react';
import type { DoneStoryView, ProjectScrumDetail } from '../../../core/repository/types.ts';
import { api } from '../../api.ts';
import {
  STORY_FILTERS,
  filterStories,
  sprintTone,
  storyCounts,
  storyTone,
  upcomingSprints,
  type StoryFilter,
} from '../../lib/repoModel.ts';
import { Chip } from '../ui/Chip.tsx';
import { Progress } from '../ui/Progress.tsx';
import { Section } from './PageSections.tsx';
import { SkeletonLines } from './RoadmapSection.tsx';

/** The filter the page was left on, for the session. */
let rememberedStoryFilter: StoryFilter = 'all';

export function StoriesSection({
  projectKey,
  detail,
  loading,
  onOpenStory,
}: {
  projectKey: string;
  detail: ProjectScrumDetail | null;
  loading: boolean;
  /** Opens a story's page. */
  onOpenStory: (storyId: string) => void;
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
            <div
              key={story.id}
              className="rp-tr rp-open"
              role="row"
              tabIndex={0}
              title={`Open story ${story.id}`}
              onClick={() => onOpenStory(story.id)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onOpenStory(story.id);
              }}
            >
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
      {detail !== null && detail.storiesDone > 0 && (
        <DoneStories projectKey={projectKey} count={detail.storiesDone} onOpenStory={onOpenStory} />
      )}
    </Section>
  );
}

/** Which projects have their finished stories unfolded, for the session: the way back from a story finds the list open. */
const unfoldedDone = new Set<string>();
/** More finished stories than this are listed only after a search narrowed them. */
const DONE_SHOWN = 60;

/** The finished stories, folded away under the open ones: read when unfolded, searchable, each opens its page. */
function DoneStories({
  projectKey,
  count,
  onOpenStory,
}: {
  projectKey: string;
  count: number;
  onOpenStory: (storyId: string) => void;
}): React.JSX.Element {
  const [isOpen, setOpenState] = useState(() => unfoldedDone.has(projectKey));
  const [stories, setStories] = useState<DoneStoryView[] | null>(null);
  const [query, setQuery] = useState('');
  const setOpen = (next: boolean): void => {
    if (next) unfoldedDone.add(projectKey);
    else unfoldedDone.delete(projectKey);
    setOpenState(next);
  };

  useEffect(() => {
    if (!isOpen) return;
    let isCurrent = true;
    api.getDoneStories(projectKey).then(
      (list) => {
        if (isCurrent) setStories(list);
      },
      () => {
        if (isCurrent) setStories([]);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [isOpen, projectKey, count]);

  const found = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter((word) => word !== '');
    const list = stories ?? [];
    if (words.length === 0) return list;
    return list.filter((story) => {
      const text = `${story.id} ${story.title} ${story.sprint ?? ''} ${story.result}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [stories, query]);

  return (
    <div className="rp-done">
      <p className="rp-sectionfoot">
        <button type="button" className="btn ghost small" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
          {isOpen ? 'Hide' : 'Show'} {count} done
        </button>
        {isOpen && (
          <input
            type="search"
            className="rp-done-search"
            value={query}
            placeholder="Search the finished stories"
            aria-label="Search the finished stories"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
      </p>
      {isOpen &&
        (stories === null ? (
          <SkeletonLines count={3} />
        ) : found.length === 0 ? (
          <p className="rp-quiet">{stories.length === 0 ? 'done/INDEX.md lists no story.' : 'No finished story matches.'}</p>
        ) : (
          <div className="rp-table rp-done-table" role="table" aria-label="Finished stories">
            {found.slice(0, DONE_SHOWN).map((story) => (
              <div
                key={story.id}
                className="rp-tr rp-open rp-done-row"
                role="row"
                tabIndex={0}
                title={story.result === '' ? `Open story ${story.id}` : story.result}
                onClick={() => onOpenStory(story.id)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  onOpenStory(story.id);
                }}
              >
                <span className="rp-id mono" role="cell">
                  {story.id}
                </span>
                <span className="ellipsis" role="cell">
                  {story.title}
                </span>
                <span className="ellipsis rp-faint" role="cell">
                  {story.hasFile ? story.result : 'file cleaned up'}
                </span>
                <span role="cell">{story.sprint !== null && <span className="rp-mini mono">{story.sprint}</span>}</span>
              </div>
            ))}
            {found.length > DONE_SHOWN && (
              <p className="rp-sectionfoot rp-faint">
                {found.length - DONE_SHOWN} more: search to narrow them down.
              </p>
            )}
          </div>
        ))}
    </div>
  );
}

/** How many planned sprints are listed before "Show all". */
const SPRINTS_SHOWN = 4;

/**
 * What comes next: the planned sprints in their order, the first one marked. The sprint that
 * runs is not repeated here ("Now" shows it); a sprint that is done but not filed yet closes
 * the list.
 */
export function NextSprintsSection({
  detail,
  loading,
  unassigned,
  onOpenStory,
}: {
  detail: ProjectScrumDetail | null;
  loading: boolean;
  /** Open stories that are in no sprint, for the line shown when nothing is planned. */
  unassigned: number;
  /** Opens a story's page. */
  onOpenStory: (storyId: string) => void;
}): React.JSX.Element {
  const [showAll, setShowAll] = useState(false);
  const { planned, finished } = upcomingSprints(detail?.sprints ?? []);
  const sprints = [...planned, ...finished];
  const shown = showAll ? sprints : sprints.slice(0, SPRINTS_SHOWN);
  const hidden = sprints.length - shown.length;
  return (
    <Section
      title="Next sprints"
      className="rp-sprints"
      aside={detail !== null && planned.length > 0 ? <span className="pill" title={`${planned.length} planned`}>{planned.length}</span> : undefined}
    >
      {detail === null ? (
        loading ? (
          <SkeletonLines count={3} />
        ) : (
          <p className="rp-quiet">The sprints could not be read.</p>
        )
      ) : sprints.length === 0 ? (
        <p className="rp-quiet">
          No sprint is planned.
          {unassigned > 0 && ` ${unassigned} open ${unassigned === 1 ? 'story is' : 'stories are'} in no sprint yet.`}
        </p>
      ) : (
        <ul className="rp-sprint-list">
          {shown.map((sprint, index) => (
            <li key={sprint.id} className="rp-sprint">
              <span className="rp-sprint-head">
                <span className="mono rp-id">{sprint.id}</span>
                <span className="rp-sprint-title" title={sprint.title}>
                  {sprint.title}
                </span>
                {sprint.state === 'planned' ? (
                  index === 0 && <span className="rp-now-tag">next</span>
                ) : (
                  <Chip tone={sprintTone(sprint.state)} title="Done, not filed under done/ yet">
                    {sprint.state}
                  </Chip>
                )}
              </span>
              <span className="rp-sprint-meta">
                {sprint.milestone !== '' && <span className="rp-mini mono" title={sprint.milestone}>{sprint.milestone.split(/\s/)[0]}</span>}
                <span className="rp-faint tabular">
                  {sprint.storiesDone > 0 ? `${sprint.storiesDone}/` : ''}
                  {sprint.storiesTotal} {sprint.storiesTotal === 1 ? 'story' : 'stories'}
                </span>
              </span>
              {sprint.stories.length > 0 && (
                <span className="rp-ms-sprints">
                  {sprint.stories.map((story) => (
                    <button
                      key={story.id}
                      type="button"
                      className={`rp-mini mono${story.isDone ? ' done' : ''}`}
                      title={`${story.title} - open the story`}
                      onClick={() => onOpenStory(story.id)}
                    >
                      {story.id}
                    </button>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {(hidden > 0 || showAll) && sprints.length > SPRINTS_SHOWN && (
        <p className="rp-sectionfoot">
          <button type="button" className="btn ghost small" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show fewer' : `Show all ${sprints.length}`}
          </button>
        </p>
      )}
    </Section>
  );
}

/** The project's intake: open ideas (title, source, date), then the taken ones with their stories, how many are done and whether they are released. */
export function IntakeSection({ detail }: { detail: ProjectScrumDetail | null }): React.JSX.Element | null {
  const all = detail?.intake ?? [];
  const items = all.filter((item) => item.status === 'open');
  const taken = all.filter((item) => item.status === 'taken');
  if (all.length === 0) return null;
  return (
    <Section title="Ideas" aside={<span className="rp-faint tabular">{items.length} waiting</span>}>
      {items.length > 0 && (
        <div className="rp-table rp-intake" role="table" aria-label="Open intake items">
          <div className="rp-tr rp-th" role="row">
            <span role="columnheader">Idea</span>
            <span role="columnheader">Source</span>
            <span role="columnheader">Date</span>
          </div>
          {items.map((item) => (
            <div key={item.id} className="rp-tr" role="row">
              <span className="ellipsis" role="cell" title={item.title}>
                {item.title}
              </span>
              <span className="ellipsis rp-faint" role="cell" title={item.source}>
                {item.source === '' ? '-' : item.source}
              </span>
              <span className="tabular rp-faint" role="cell">
                {item.created ?? '-'}
              </span>
            </div>
          ))}
        </div>
      )}
      {taken.map((item) => {
        const done = item.stories.filter((s) => s.status === 'done').length;
        return (
          <div key={item.id} className="rp-idea">
            <p className="ellipsis" title={item.title}>
              {item.title}
              <span className="rp-faint tabular"> - {done} of {item.stories.length} done</span>
              {item.releasedIn !== null && <span className="rp-faint"> - released in {item.releasedIn}</span>}
            </p>
            <ul className="rp-sprint-list">
              {item.stories.map((story) => (
                <li key={story.id} className="rp-sprint rp-faint">
                  <span className="tabular rp-id">{story.id}</span> <span title={story.title}>{story.title}</span>{' '}
                  <Chip tone={storyTone(story.status)}>{story.status}</Chip>{' '}
                  {story.sprint !== null && <span className="tabular">{story.sprint}</span>}{' '}
                  {story.released && <Chip tone="ok">released</Chip>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </Section>
  );
}
