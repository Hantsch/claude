/**
 * The page of one project: the head with the actions, the figures, what runs now, what waits on
 * the owner, the next sprints, the roadmap, the stories with their sprint, what the project's
 * ai-scrum files weigh, and the live sessions. The head, with its line of chips (the kingdom's
 * among them once the bridge to the court is set up), stays in place while the page scrolls.
 * The next sprints sit beside "Waiting on you" when the window is wide enough for three columns,
 * else above the roadmap. A story opens its own page (`StoryPage.tsx`).
 *
 * The head, the figures, Now and Waiting come from what the hub already knows, so the page is
 * there the moment it opens; the roadmap, the stories and the sprints arrive with the detail
 * (`useProjectOnPage`).
 */

import { useCallback, useEffect, useRef } from 'react';
import { useAppData } from '../../data.tsx';
import { kingdomMark } from '../../lib/bridgeModel.ts';
import { inboxKey } from '../../lib/inboxModel.ts';
import { statTiles } from '../../lib/repoModel.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useMediaQuery } from '../ui/hooks.ts';
import { NowSection, SessionsSection, WaitingSection } from './PageSections.tsx';
import { ProjectHeader, ProjectMissing, type Crumb } from './ProjectHeader.tsx';
import { RoadmapSection } from './RoadmapSection.tsx';
import { StorageSection } from './StorageSection.tsx';
import { IntakeSection, NextSprintsSection, StoriesSection } from './StoriesSection.tsx';
import { useFlash } from './parts.tsx';
import { useBridge } from './useBridge.ts';
import { useBackKey, useProjectOnPage } from './useProjectOnPage.ts';
import '../../projects-view.css';

/** From this window width on, the next sprints fit beside "Now" and "Waiting on you". */
const THREE_COLUMNS = '(min-width: 1680px)';

/** Where each project's page was scrolled to, so the way back from a story lands where it left. */
const rememberedScroll = new Map<string, number>();

export function ProjectPage({ projectKey }: { projectKey: string }): React.JSX.Element {
  const { later, now, navigate } = useAppData();
  const { project, detail, load, read } = useProjectOnPage(projectKey);
  const { flash, run } = useFlash();
  const isWide = useMediaQuery(THREE_COLUMNS);
  const bridge = useBridge();
  const kingdom = kingdomMark(bridge.view, projectKey);

  const back = useCallback((): void => navigate({ tab: 'projects' }), [navigate]);
  useBackKey(back);
  const openStory = useCallback(
    (storyId: string): void => navigate({ tab: 'projects', projectKey, storyId }),
    [navigate, projectKey],
  );

  // Back from a story: the page is as tall as before once the detail is in, then it can scroll there.
  const view = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || detail === null) return;
    restored.current = true;
    const top = rememberedScroll.get(projectKey) ?? 0;
    if (top > 0 && view.current !== null) view.current.scrollTop = top;
  }, [detail, projectKey]);

  const crumbs: Crumb[] = [
    { label: 'Projects', title: 'Back to Projects (Esc)', onClick: back },
    ...(project === null ? [] : [{ label: project.name }]),
  ];

  if (project === null) return <ProjectMissing crumbs={crumbs} load={load} onBack={back} onRetry={read} />;

  const scrum = project.scrum ?? detail?.project.scrum ?? null;
  const scrumDetail = detail?.detail ?? null;
  const cards = project.cards;
  const reading = load === 'loading';
  const storage = project.storage ?? detail?.project.storage ?? null;
  const nextSprints = (
    <NextSprintsSection detail={scrumDetail} loading={reading} unassigned={project.stories.unassigned} onOpenStory={openStory} />
  );

  return (
    <div
      className="view rp-page"
      ref={view}
      onScroll={(event) => {
        rememberedScroll.set(projectKey, event.currentTarget.scrollTop);
      }}
    >
      <ProjectHeader
        project={project}
        detail={detail}
        crumbs={crumbs}
        flash={flash}
        run={run}
        kingdom={
          kingdom === null
            ? null
            : { mark: kingdom, onMark: (mark) => bridge.mark(projectKey, mark), onOpenSettings: () => navigate({ tab: 'settings' }) }
        }
      />

      {project.error !== null && (
        <div className="rp-warning" role="status">
          <Icon name="alert" size={14} />
          <span className="ellipsis" title={project.error}>
            Could not read the ai-scrum state: {project.error}
          </span>
        </div>
      )}

      {project.hasScrum && scrum !== null ? (
        <>
          <div className="rp-stats" aria-label="Figures">
            {statTiles(scrum, cards, scrumDetail?.stories ?? null).map((tile) => (
              <div key={tile.id} className="stat">
                <span className="stat-label">{tile.label}</span>
                <span className={`stat-value${tile.warn ? ' warn' : ''}`}>{tile.value}</span>
                <span className="stat-sub" title={tile.sub}>
                  {tile.sub}
                </span>
              </div>
            ))}
          </div>

          <div className={`rp-top-grid${isWide ? ' three' : ''}`}>
            <NowSection scrum={scrum} active={project.active} now={now} />
            <WaitingSection
              projectKey={projectKey}
              scrum={scrum}
              later={later}
              now={now}
              onOpenCard={(cardId) => navigate({ tab: 'inbox', projectKey, cardKey: inboxKey(projectKey, cardId) })}
              onOpenInbox={() => navigate({ tab: 'inbox', projectKey })}
            />
            {isWide && nextSprints}
          </div>

          <div className={`rp-cols${isWide ? ' two' : ''}`}>
            {!isWide && nextSprints}
            <RoadmapSection scrum={scrum} detail={scrumDetail} loading={reading} />
            <StoriesSection projectKey={projectKey} detail={scrumDetail} loading={reading} onOpenStory={openStory} />
          </div>

          <IntakeSection detail={scrumDetail} />

          <StorageSection projectKey={projectKey} projectName={project.name} storage={storage} onCleaned={read} />
        </>
      ) : (
        !project.hasScrum && (
          <>
            {project.active !== null && <SessionsSection project={project.active} now={now} />}
            <EmptyState icon="grid" title="No ai-scrum in this project">
              Open it in VS Code and run /ai-scrum:setup to plan it here.
            </EmptyState>
          </>
        )
      )}

      {project.hasScrum && project.active !== null && <SessionsSection project={project.active} now={now} />}
    </div>
  );
}
