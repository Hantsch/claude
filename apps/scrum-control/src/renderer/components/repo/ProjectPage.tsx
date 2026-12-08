/**
 * The page of one project: header with the actions, the figures, what runs now, what waits on
 * the owner, the next sprints, the roadmap, the stories with their sprint and the live sessions.
 * The header stays in place while the page scrolls. The next sprints sit beside "Waiting on you"
 * when the window is wide enough for three columns, else above the roadmap.
 *
 * The header, the figures, Now and Waiting come from what the hub already knows, so the page
 * is there the moment it opens; the roadmap, the stories and the sprints arrive with
 * `getProjectDetail` - on open, every 15 s while shown, and again when the project's own state
 * changed (a cheap fingerprint, not every 5 s beat).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectDetail } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { useAppData } from '../../data.tsx';
import { lastActivityByProject } from '../../lib/activityModel.ts';
import { formatDateTime } from '../../lib/format.ts';
import { inboxKey } from '../../lib/inboxModel.ts';
import { hubProjects, lastWorkedText, liveText, projectFingerprint, statTiles } from '../../lib/repoModel.ts';
import { Chip } from '../ui/Chip.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Icon } from '../ui/Icon.tsx';
import { StickyHeader } from '../ui/StickyHeader.tsx';
import { ViewHeader } from '../ui/ViewHeader.tsx';
import { useMediaQuery } from '../ui/hooks.ts';
import { NowSection, SessionsSection, WaitingSection } from './PageSections.tsx';
import { RoadmapSection } from './RoadmapSection.tsx';
import { NextSprintsSection, StoriesSection } from './StoriesSection.tsx';
import { LiveDot, useFlash } from './parts.tsx';
import '../../projects-view.css';

/** How often the detail is read again while the page is shown. */
const DETAIL_REFRESH_MS = 15_000;

/** From this window width on, the next sprints fit beside "Now" and "Waiting on you". */
const THREE_COLUMNS = '(min-width: 1680px)';

type Load = 'loading' | 'ready' | 'missing' | 'failed';

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable="true"]');

export function ProjectPage({ projectKey }: { projectKey: string }): React.JSX.Element {
  const { projects, repo, later, favourites, setFavourite, activity, now, navigate } = useAppData();
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [load, setLoad] = useState<Load>('loading');
  const { flash, run } = useFlash();
  const isWide = useMediaQuery(THREE_COLUMNS);

  const extras = useMemo(() => ({ favourites, lastActivity: lastActivityByProject(activity) }), [favourites, activity]);
  const hub = useMemo(
    () => hubProjects(projects, repo.projects, later, now, extras).find((project) => project.key === projectKey) ?? null,
    [projects, repo.projects, later, now, extras, projectKey],
  );
  // Until the hub knows the project (a page opened from a message), the detail's own project stands in.
  const project = useMemo(
    () => hub ?? (detail === null ? null : (hubProjects([], [detail.project], later, now, extras)[0] ?? null)),
    [hub, detail, later, now, extras],
  );
  const fingerprint = projectFingerprint(hub);

  // The newest read wins: an answer for an older request is dropped.
  const request = useRef(0);
  const read = useCallback((): void => {
    const mine = ++request.current;
    api.getProjectDetail(projectKey).then(
      (result) => {
        if (mine !== request.current) return;
        setDetail(result);
        setLoad(result === null ? 'missing' : 'ready');
      },
      () => {
        if (mine !== request.current) return;
        setLoad((current) => (current === 'ready' ? current : 'failed'));
      },
    );
  }, [projectKey]);

  useEffect(() => {
    read();
  }, [read, fingerprint]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) read();
    }, DETAIL_REFRESH_MS);
    return () => {
      clearInterval(timer);
      request.current++;
    };
  }, [read]);

  const back = useCallback((): void => navigate({ tab: 'projects' }), [navigate]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const isBack = (event.key === 'Escape' && !event.altKey) || (event.key === 'ArrowLeft' && event.altKey);
      if (!isBack || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
      event.preventDefault();
      back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [back]);

  const backButton = (
    <nav className="crumbs" aria-label="Back">
      <button type="button" onClick={back} title="Back to Projects (Esc)">
        <Icon name="chevron-left" />
        Projects
      </button>
      {project !== null && (
        <>
          <span className="sep">/</span>
          <span className="ellipsis">{project.name}</span>
        </>
      )}
    </nav>
  );

  if (project === null) {
    return (
      <div className="view">
        {backButton}
        {load === 'loading' ? (
          <div className="empty">Reading the project...</div>
        ) : (
          <EmptyState
            icon="search"
            title={load === 'failed' ? 'The project could not be read' : 'This project is not known'}
            actions={
              <>
                <button type="button" className="btn primary" onClick={back}>
                  <Icon name="chevron-left" />
                  Back to Projects
                </button>
                {load === 'failed' && (
                  <button type="button" className="btn" onClick={read}>
                    <Icon name="refresh" />
                    Try again
                  </button>
                )}
              </>
            }
          >
            {load === 'failed'
              ? 'Reading it failed. Try again, or go back.'
              : 'It is in none of your project folders and has no open window. A rescan may find it.'}
          </EmptyState>
        )}
      </div>
    );
  }

  const scrum = project.scrum ?? detail?.project.scrum ?? null;
  const scrumDetail = detail?.detail ?? null;
  const cards = project.cards;
  const live = liveText(project);
  const worked = lastWorkedText(project.lastActivityAt, now);
  const reading = load === 'loading';
  const nextSprints = <NextSprintsSection detail={scrumDetail} loading={reading} unassigned={project.stories.unassigned} />;

  return (
    <div className="view rp-page">
      <StickyHeader>
        {backButton}
        <ViewHeader
          title={project.name}
          subtitle={
            <button
              type="button"
              className="rp-path"
              title="Copy path"
              onClick={() => run(() => api.copyText(project.path), 'Path copied')}
            >
              <span className="mono ellipsis">{project.path}</span>
              <Icon name="copy" size={12} />
            </button>
          }
        >
          <button type="button" className="btn primary" onClick={() => run(() => api.openInVsCode(projectKey), 'Opening in VS Code')}>
            <Icon name="vscode" />
            Open in VS Code
          </button>
          <button type="button" className="btn" onClick={() => run(() => api.openProjectFolder(projectKey), 'Opened the folder')}>
            <Icon name="folder" />
            Open folder
          </button>
          <button type="button" className="btn" onClick={() => run(() => api.copyText(project.path), 'Path copied')}>
            <Icon name="copy" />
            Copy path
          </button>
          <button
            type="button"
            className={`icon-btn rp-fav${project.isFavourite ? ' on' : ''}`}
            title={project.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
            aria-label={project.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
            aria-pressed={project.isFavourite}
            onClick={() => setFavourite(projectKey, !project.isFavourite)}
          >
            <Icon name="star" filled={project.isFavourite} />
          </button>
        </ViewHeader>
      </StickyHeader>

      <div className="rp-meta">
        <div className="rp-meta-chips">
          {live !== null && (
            <span className="rp-live">
              <LiveDot project={project} />
              {live}
            </span>
          )}
          {project.branch !== null && (
            <Chip title="Checked-out branch">
              <Icon name="branch" size={12} />
              {project.branch}
            </Chip>
          )}
          {scrumDetail !== null && !scrumDetail.stage.isDefault && <Chip tone="info" title="Stage">{scrumDetail.stage.name}</Chip>}
          {project.hasScrum ? (
            <Chip tone="info">ai-scrum{scrum?.version != null ? ` ${scrum.version}` : ''}</Chip>
          ) : (
            <Chip tone="muted">no ai-scrum</Chip>
          )}
          {project.isWsl && <Chip title="Runs on WSL">WSL</Chip>}
          {project.needsMe && <Chip tone="warn">needs you</Chip>}
          {worked !== null && (
            <span className="rp-worked" title={`Last worked on ${formatDateTime(project.lastActivityAt)}`}>
              last worked on {worked}
            </span>
          )}
        </div>
        {flash !== null && (
          <span className={`rp-flash inline${flash.ok ? '' : ' bad'}`} role="status">
            <Icon name={flash.ok ? 'check' : 'alert'} size={14} />
            <span className="ellipsis" title={flash.text}>
              {flash.text}
            </span>
          </span>
        )}
      </div>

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
            <StoriesSection detail={scrumDetail} loading={reading} />
          </div>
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
