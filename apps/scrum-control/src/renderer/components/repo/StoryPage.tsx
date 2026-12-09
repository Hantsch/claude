/**
 * The page of one story (CONCEPT §6): the project's head stays, and under it the story as it is
 * meant to be read - what it is and where it stands, its criteria as a checklist with the test
 * that proves each, its deliverables, its plan, what was decided and what is open, and its
 * design prototypes to click through. Read fresh on open and again whenever the project is.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StoryPageView } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { useAppData } from '../../data.tsx';
import { inboxKey } from '../../lib/inboxModel.ts';
import { sprintTone, storyTone } from '../../lib/repoModel.ts';
import { storyLayout, type StoryPart } from '../../lib/storyModel.ts';
import { Chip } from '../ui/Chip.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Inline } from '../ui/Inline.tsx';
import { Progress } from '../ui/Progress.tsx';
import { Section } from './PageSections.tsx';
import { ProjectHeader, ProjectMissing, type Crumb } from './ProjectHeader.tsx';
import { PrototypeCard } from './PrototypeCard.tsx';
import { SkeletonLines } from './RoadmapSection.tsx';
import { Entries } from './StoryBlocks.tsx';
import { useFlash } from './parts.tsx';
import { useBackKey, useProjectOnPage } from './useProjectOnPage.ts';
import '../../projects-view.css';
import '../../story.css';

type Load = 'loading' | 'ready' | 'missing' | 'failed';

/** Titles as the page shows them, where the file's own heading says more than a reader needs. */
const TITLE: Partial<Record<StoryPart['key'], string>> = {
  criteria: 'Acceptance criteria',
  questions: 'Open questions',
  decisions: 'Decisions',
  hints: 'Model hints',
};

function Meter({ label, done, total }: { label: string; done: number; total: number }): React.JSX.Element {
  return (
    <div className="st-meter">
      <span className="st-meter-label">{label}</span>
      <span className="st-meter-value tabular">
        {done}
        <span className="rp-faint">/{total}</span>
      </span>
      <Progress value={done} max={total} tone={total > 0 && done >= total ? 'ok' : undefined} />
    </div>
  );
}

function Part({ part, onCopy }: { part: StoryPart; onCopy: (text: string) => void }): React.JSX.Element {
  return (
    <Section
      title={TITLE[part.key] ?? (part.title === '' ? 'Notes' : part.title)}
      className={`st-part st-${part.key}`}
      aside={
        part.total > 0 ? (
          <span className={`pill${part.done >= part.total ? ' accent' : ''}`} title={`${part.done} of ${part.total} done`}>
            {part.done}/{part.total}
          </span>
        ) : undefined
      }
    >
      <Entries entries={part.entries} onCopy={onCopy} />
    </Section>
  );
}

export function StoryPage({ projectKey, storyId }: { projectKey: string; storyId: string }): React.JSX.Element {
  const { navigate } = useAppData();
  const { project, detail, load, read } = useProjectOnPage(projectKey);
  const { flash, run } = useFlash();
  const [story, setStory] = useState<StoryPageView | null>(null);
  const [state, setState] = useState<Load>('loading');

  // The newest read wins; an unchanged story keeps its object, so nothing below renders again.
  const request = useRef(0);
  const readStory = useCallback((): void => {
    const mine = ++request.current;
    api.getStory(projectKey, storyId).then(
      (result) => {
        if (mine !== request.current) return;
        setStory((current) => (current !== null && JSON.stringify(current) === JSON.stringify(result) ? current : result));
        setState(result === null ? 'missing' : 'ready');
      },
      () => {
        if (mine !== request.current) return;
        setState((current) => (current === 'ready' ? current : 'failed'));
      },
    );
  }, [projectKey, storyId]);

  // With the project: on open, and whenever its detail was read again.
  useEffect(() => {
    readStory();
    return () => {
      request.current++;
    };
  }, [readStory, detail]);

  const toProjects = useCallback((): void => navigate({ tab: 'projects' }), [navigate]);
  const toProject = useCallback((): void => navigate({ tab: 'projects', projectKey }), [navigate, projectKey]);
  useBackKey(toProject);

  const layout = useMemo(() => (story === null ? null : storyLayout(story)), [story]);
  const copy = useCallback((text: string): void => run(() => api.copyText(text), 'Copied'), [run]);

  const crumbs: Crumb[] = [
    { label: 'Projects', title: 'Back to Projects', onClick: toProjects },
    ...(project === null ? [] : [{ label: project.name, title: 'Back to the project (Esc)', onClick: toProject }]),
    { label: story === null ? storyId : `${story.id} ${story.title}`, title: story?.title },
  ];

  if (project === null) return <ProjectMissing crumbs={crumbs} load={load} onBack={toProjects} onRetry={read} />;

  const open = detail?.detail?.stories.find((candidate) => candidate.id === story?.id) ?? null;
  const sprintId = open?.sprintId ?? story?.sprint ?? null;
  const cards = (project.scrum?.cards ?? []).filter((card) => story !== null && card.story !== null && Number(card.story) === Number(story.id));

  return (
    <div className="view rp-page st-page">
      <ProjectHeader project={project} detail={detail} crumbs={crumbs} flash={flash} run={run} />

      {story === null || layout === null ? (
        state === 'loading' ? (
          <section className="card st-head">
            <SkeletonLines count={5} />
          </section>
        ) : (
          <EmptyState
            icon="search"
            title={state === 'failed' ? 'The story could not be read' : `No story ${storyId} in this project`}
            actions={
              <button type="button" className="btn primary" onClick={toProject}>
                <Icon name="chevron-left" />
                Back to {project.name}
              </button>
            }
          >
            {state === 'failed' ? 'Reading it failed. Go back and open it again.' : 'It was renamed or removed since the page listed it.'}
          </EmptyState>
        )
      ) : (
        <>
          <section className="card st-head" aria-label="Story">
            <div className="st-head-row">
              <span className="st-id mono">{story.id}</span>
              <div className="st-head-text">
                <h2 className="st-title">{story.title}</h2>
                <div className="st-chips">
                  <Chip tone={storyTone(story.status)} title="Status">
                    {story.status}
                  </Chip>
                  <Chip tone={story.kind === 'debt' ? 'warn' : 'muted'} title="Kind">
                    {story.kind}
                  </Chip>
                  {sprintId !== null ? (
                    <Chip tone={open?.sprintState != null ? sprintTone(open.sprintState) : 'muted'} title="Sprint">
                      {sprintId}
                    </Chip>
                  ) : (
                    !story.isFiled && (
                      <Chip tone="warn" title="Not in any sprint">
                        unassigned
                      </Chip>
                    )
                  )}
                  {story.changeType !== null && <Chip title="Change type">{story.changeType}</Chip>}
                  {story.prototypes.length > 0 && (
                    <Chip tone="info" title="Design prototypes linked to this story">
                      {story.prototypes.length} {story.prototypes.length === 1 ? 'prototype' : 'prototypes'}
                    </Chip>
                  )}
                  {story.created !== null && <span className="rp-faint st-created">created {story.created}</span>}
                </div>
              </div>
              {story.path !== null && (
                <div className="st-head-tools">
                  <button type="button" className="btn small" onClick={() => run(() => api.openStoryFile(projectKey, story.id), 'Opened the file')}>
                    <Icon name="external" size={14} />
                    Open file
                  </button>
                  <button type="button" className="btn small" onClick={() => copy(story.path ?? '')} title={story.path}>
                    <Icon name="copy" size={14} />
                    Copy path
                  </button>
                </div>
              )}
            </div>

            {story.result !== null && story.result !== '' && (
              <p className="st-result">
                <Icon name="check" size={14} />
                <span>
                  <Inline text={story.result} />
                </span>
              </p>
            )}

            {(story.criteriaTotal > 0 || story.deliverablesTotal > 0) && (
              <div className="st-meters">
                {story.criteriaTotal > 0 && <Meter label="Acceptance criteria" done={story.criteriaDone} total={story.criteriaTotal} />}
                {story.deliverablesTotal > 0 && <Meter label="Deliverables" done={story.deliverablesDone} total={story.deliverablesTotal} />}
              </div>
            )}

            {story.commit !== null && (
              <p className="st-commit">
                <span className="rp-label">Commit</span>
                <code className="cmd" title="Click to copy" onClick={() => copy(story.commit ?? '')}>
                  {story.commit}
                </code>
              </p>
            )}
          </section>

          {story.path === null && (
            <div className="rp-warning st-removed" role="status">
              <Icon name="alert" size={14} />
              <span>
                This story's file was cleaned up. Its line in done/INDEX.md is what you see here; the full text is in the project's git
                history.
              </span>
            </div>
          )}

          {cards.length > 0 && (
            <Section title="Waiting on you" className="st-cards" aside={<span className="pill warn">{cards.length}</span>}>
              <ul className="st-card-list">
                {cards.map((card) => (
                  <li key={card.id}>
                    <button
                      type="button"
                      className="st-card-row"
                      onClick={() => navigate({ tab: 'inbox', projectKey, cardKey: inboxKey(projectKey, card.id) })}
                      title="Open in the Inbox"
                    >
                      <span className={`ib-kind ${card.kind}`}>{card.kind.toUpperCase()}</span>
                      <span className="mono rp-id">{card.id}</span>
                      <span className="ellipsis">{card.title}</span>
                      <Icon name="chevron-right" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {(layout.main.length > 0 || layout.side.length > 0) && (
            <div className={`st-grid${layout.side.length === 0 || layout.main.length === 0 ? ' one' : ''}`}>
              {layout.main.length > 0 && (
                <div className="st-col">
                  {layout.main.map((part, index) => (
                    <Part key={`${part.title}#${index}`} part={part} onCopy={copy} />
                  ))}
                </div>
              )}
              {layout.side.length > 0 && (
                <aside className="st-col st-side">
                  {layout.side.map((part, index) => (
                    <Part key={`${part.title}#${index}`} part={part} onCopy={copy} />
                  ))}
                </aside>
              )}
            </div>
          )}

          {story.prototypes.length > 0 && (
            <div className="st-protos">
              <h2 className="st-protos-title">
                Design {story.prototypes.length === 1 ? 'prototype' : 'prototypes'}
                <span className="rp-faint"> - click through it here</span>
              </h2>
              {story.prototypes.map((prototype) => (
                <PrototypeCard key={prototype.id} projectKey={projectKey} storyId={story.id} prototype={prototype} run={run} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
