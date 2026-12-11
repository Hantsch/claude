/**
 * The head of a page about one project, the same on the project page and on a story's page: the
 * way back, the name and the path, the actions (VS Code, folder, path, star), and under it the
 * line of chips that says what the project is doing. All of it stays in place while the page scrolls.
 */

import type { ProjectActionResult, ProjectDetail } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { useAppData } from '../../data.tsx';
import { formatDateTime } from '../../lib/format.ts';
import { lastWorkedText, liveText, type HubProject } from '../../lib/repoModel.ts';
import { Chip } from '../ui/Chip.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Icon } from '../ui/Icon.tsx';
import { StickyHeader } from '../ui/StickyHeader.tsx';
import { ViewHeader } from '../ui/ViewHeader.tsx';
import { KingdomMenu, type KingdomControl } from './KingdomMenu.tsx';
import { LiveDot, type Flash } from './parts.tsx';

/** One step of the way back; the last one is where the owner is and has no `onClick`. */
export interface Crumb {
  label: string;
  title?: string;
  onClick?: () => void;
}

export function Crumbs({ crumbs }: { crumbs: readonly Crumb[] }): React.JSX.Element {
  return (
    <nav className="crumbs" aria-label="Back">
      {crumbs.map((crumb, index) => (
        <span key={index} className="crumb">
          {index > 0 && <span className="sep">/</span>}
          {crumb.onClick !== undefined ? (
            <button type="button" onClick={crumb.onClick} title={crumb.title}>
              {index === 0 && <Icon name="chevron-left" />}
              <span className="ellipsis">{crumb.label}</span>
            </button>
          ) : (
            <span className="ellipsis" title={crumb.title}>
              {crumb.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function ProjectHeader({
  project,
  detail,
  crumbs,
  flash,
  run,
  kingdom = null,
}: {
  project: HubProject;
  /** The project's place at the court and its marks; null while the bridge is off (and on a story's page). */
  kingdom?: KingdomControl | null;
  detail: ProjectDetail | null;
  crumbs: readonly Crumb[];
  flash: Flash | null;
  run: (action: () => Promise<ProjectActionResult | void>, okText: string) => void;
}): React.JSX.Element {
  const { setFavourite, now } = useAppData();
  const scrum = project.scrum ?? detail?.project.scrum ?? null;
  const stage = detail?.detail?.stage ?? null;
  const live = liveText(project);
  const worked = lastWorkedText(project.lastActivityAt, now);
  return (
    <>
      <StickyHeader>
        <Crumbs crumbs={crumbs} />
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
          <button type="button" className="btn primary" onClick={() => run(() => api.openInVsCode(project.key), 'Opening in VS Code')}>
            <Icon name="vscode" />
            Open in VS Code
          </button>
          <button type="button" className="btn" onClick={() => run(() => api.openProjectFolder(project.key), 'Opened the folder')}>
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
            onClick={() => setFavourite(project.key, !project.isFavourite)}
          >
            <Icon name="star" filled={project.isFavourite} />
          </button>
        </ViewHeader>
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
            {stage !== null && !stage.isDefault && <Chip tone="info" title="Stage">{stage.name}</Chip>}
            {project.hasScrum ? (
              <Chip tone="info">ai-scrum{scrum?.version != null ? ` ${scrum.version}` : ''}</Chip>
            ) : (
              <Chip tone="muted">no ai-scrum</Chip>
            )}
            {project.isWsl && <Chip title="Runs on WSL">WSL</Chip>}
            {kingdom !== null && <KingdomMenu {...kingdom} now={now} />}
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
      </StickyHeader>
    </>
  );
}

/** The page of a project nobody knows (any more), or that is still being read. */
export function ProjectMissing({
  crumbs,
  load,
  onBack,
  onRetry,
}: {
  crumbs: readonly Crumb[];
  load: 'loading' | 'ready' | 'missing' | 'failed';
  onBack: () => void;
  onRetry: () => void;
}): React.JSX.Element {
  return (
    <div className="view">
      <Crumbs crumbs={crumbs} />
      {load === 'loading' ? (
        <div className="empty">Reading the project...</div>
      ) : (
        <EmptyState
          icon="search"
          title={load === 'failed' ? 'The project could not be read' : 'This project is not known'}
          actions={
            <>
              <button type="button" className="btn primary" onClick={onBack}>
                <Icon name="chevron-left" />
                Back to Projects
              </button>
              {load === 'failed' && (
                <button type="button" className="btn" onClick={onRetry}>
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
