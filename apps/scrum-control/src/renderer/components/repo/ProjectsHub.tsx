/**
 * The Projects view (CONCEPT section 3): every project of the repository folders - and the
 * active ones outside them - as tiles under a heading per folder, with search, filters and an
 * order (needs me first, last worked on, name), and the page of one project when the navigation
 * target names it. The tiles come from `hubProjects` (lib/repoModel.ts); this file only holds
 * what is on screen. The head with the search stays in place while the tiles scroll.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api.ts';
import { hasAppModifier } from '../../lib/platform.ts';
import { useAppData } from '../../data.tsx';
import { lastActivityByProject } from '../../lib/activityModel.ts';
import { kingdomMark } from '../../lib/bridgeModel.ts';
import {
  HUB_FILTERS,
  HUB_SORTS,
  filterCounts,
  filterProjects,
  groupProjects,
  hubProjects,
  hubSubtitle,
  type HubFilter,
  type HubProject,
  type HubSort,
} from '../../lib/repoModel.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Icon } from '../ui/Icon.tsx';
import { StickyHeader } from '../ui/StickyHeader.tsx';
import { ViewHeader } from '../ui/ViewHeader.tsx';
import { useStoredChoice } from '../ui/hooks.ts';
import { AddFolder } from './AddFolder.tsx';
import { ProjectPage } from './ProjectPage.tsx';
import { StoryPage } from './StoryPage.tsx';
import { ProjectTile } from './ProjectTile.tsx';
import { useFlash } from './parts.tsx';
import { useBridge } from './useBridge.ts';
import '../../repo.css';

/** What the hub was left on, so a trip to a project page and back (or to another view) finds it as it was. */
let rememberedFilter: HubFilter = 'all';
let rememberedQuery = '';
let rememberedScroll = 0;

/** Where the order of the tiles is remembered across restarts. */
const SORT_KEY = 'scrum-control.hubSort';
const SORTS: readonly HubSort[] = HUB_SORTS.map((entry) => entry.id);

export function ProjectsHub(): React.JSX.Element {
  const { target } = useAppData();
  if (target.tab === 'projects' && target.projectKey !== null) {
    if (target.storyId !== null) {
      return <StoryPage key={`${target.projectKey}#${target.storyId}`} projectKey={target.projectKey} storyId={target.storyId} />;
    }
    return <ProjectPage key={target.projectKey} projectKey={target.projectKey} />;
  }
  return <Hub />;
}

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable="true"]');

function Hub(): React.JSX.Element {
  const { projects, projectsLoaded, repo, later, favourites, setFavourite, activity, now, navigate } = useAppData();
  const [filter, setFilterState] = useState<HubFilter>(rememberedFilter);
  const [sort, setSort] = useStoredChoice<HubSort>(SORT_KEY, SORTS, 'urgency');
  const [query, setQueryState] = useState(rememberedQuery);
  const [rescanning, setRescanning] = useState(false);
  const { flash, run } = useFlash();
  const { view: bridge } = useBridge();
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const setFilter = (next: HubFilter): void => {
    rememberedFilter = next;
    setFilterState(next);
  };
  const setQuery = (next: string): void => {
    rememberedQuery = next;
    setQueryState(next);
  };

  useLayoutEffect(() => {
    if (root.current !== null) root.current.scrollTop = rememberedScroll;
  }, []);

  // `/` and Ctrl+F go to the search field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const slash = event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey && !isTyping(event.target);
      const find = hasAppModifier(event) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f';
      if (!slash && !find) return;
      event.preventDefault();
      search.current?.focus();
      search.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const lastActivity = useMemo(() => lastActivityByProject(activity), [activity]);
  const all = useMemo(
    () => hubProjects(projects, repo.projects, later, now, { favourites, lastActivity }),
    [projects, repo.projects, later, now, favourites, lastActivity],
  );
  const counts = useMemo(() => filterCounts(all, query), [all, query]);
  const shown = useMemo(() => filterProjects(all, filter, query), [all, filter, query]);
  const groups = useMemo(() => groupProjects(shown, sort, now), [shown, sort, now]);
  const scanning = rescanning || repo.scanning;

  const rescan = (): void => {
    setRescanning(true);
    api
      .refreshRepository()
      .catch(() => undefined)
      .finally(() => setRescanning(false));
  };
  const open = (project: HubProject): void => navigate({ tab: 'projects', projectKey: project.key });
  const vscode = (project: HubProject): void =>
    run(() => api.openInVsCode(project.key), `Opening ${project.name} in VS Code`);
  const folder = (project: HubProject): void =>
    run(() => api.openProjectFolder(project.key), `Opened the folder of ${project.name}`);

  const noRoots = repo.roots.length === 0;
  const firstScan = repo.scannedAt === null && (repo.scanning || rescanning);
  const emptyHub = all.length === 0;

  let body: React.JSX.Element;
  if (emptyHub && noRoots) {
    body = (
      <EmptyState
        icon="grid"
        title="Tell Scrum Control where your projects live"
        actions={<AddFolder suggestions={repo.suggestions} />}
      >
        Pick the folder that holds your projects. Scrum Control lists every project in it, with its progress and
        what waits on you.
      </EmptyState>
    );
  } else if (emptyHub && (firstScan || !projectsLoaded)) {
    body = <div className="empty">Looking for projects...</div>;
  } else if (emptyHub) {
    body = (
      <EmptyState
        icon="folder"
        title="No projects found in your folders"
        actions={
          <>
            <button type="button" className="btn" onClick={rescan} disabled={scanning}>
              <Icon name="refresh" />
              Rescan
            </button>
            <AddFolder suggestions={[]} label="Add another folder..." primary={false} />
          </>
        }
      >
        A folder is a project when it holds a .git folder or .claude/ai-scrum.md. A folder that is not one is
        looked into one level deep, so a folder of projects works too.
      </EmptyState>
    );
  } else if (shown.length === 0) {
    body = (
      <EmptyState
        icon="search"
        title="No project matches"
        actions={
          <button
            type="button"
            className="btn"
            onClick={() => {
              setFilter('all');
              setQuery('');
            }}
          >
            Clear filter and search
          </button>
        }
      >
        {filter === 'favourites' && query.trim() === ''
          ? 'No project is starred yet. Point at a tile and click its star to keep it here.'
          : `${query.trim() !== '' ? `Nothing matches "${query.trim()}"` : 'No project fits this filter'}${
              filter !== 'all' ? ` among ${HUB_FILTERS.find((f) => f.id === filter)?.label.toLowerCase() ?? ''} projects.` : '.'
            }`}
      </EmptyState>
    );
  } else {
    body = (
      <>
        {noRoots && (
          <div className="rp-banner">
            <div className="rp-banner-text">
              <strong>Only the open projects are listed.</strong>
              <span>Add the folder that holds your projects to see all of them.</span>
            </div>
            <div className="rp-banner-actions">
              <AddFolder suggestions={repo.suggestions.slice(0, 2)} label="Choose folder..." primary={false} />
            </div>
          </div>
        )}
        {groups.map((group) => (
          <section key={group.label} className="rp-group" aria-label={group.label}>
            <h2 className="rp-group-head">
              <span className="ellipsis">{group.label}</span>
              <span className="pill">{group.projects.length}</span>
              {group.needsMe > 0 && <span className="pill warn" title={`${group.needsMe} need you`}>{group.needsMe} need you</span>}
            </h2>
            <ul className="rp-grid">
              {group.projects.map((project) => (
                <ProjectTile
                  key={project.key}
                  project={project}
                  now={now}
                  onOpen={() => open(project)}
                  onVsCode={() => vscode(project)}
                  onFolder={() => folder(project)}
                  onFavourite={() => setFavourite(project.key, !project.isFavourite)}
                  kingdom={kingdomMark(bridge, project.key)}
                />
              ))}
            </ul>
          </section>
        ))}
      </>
    );
  }

  return (
    <div
      className="view"
      ref={root}
      onScroll={(event) => {
        rememberedScroll = event.currentTarget.scrollTop;
      }}
    >
      <StickyHeader>
        <ViewHeader title="Projects" subtitle={hubSubtitle(all, repo.scannedAt, now)}>
          <button
            type="button"
            className={`btn small${scanning ? ' spin' : ''}`}
            onClick={rescan}
            disabled={scanning}
            title="Look for projects again"
          >
            <Icon name="refresh" size={14} />
            {scanning ? 'Scanning' : 'Rescan'}
          </button>
        </ViewHeader>
        <div className="rp-toolbar">
          <label className="search rp-search">
            <Icon name="search" />
            <input
              ref={search}
              type="search"
              value={query}
              placeholder="Search projects"
              aria-label="Search projects"
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                if (query !== '') setQuery('');
                else event.currentTarget.blur();
              }}
            />
            {query === '' && <span className="kbd rp-slash" aria-hidden="true">/</span>}
          </label>
          <div className="seg" role="group" aria-label="Filter projects">
            {HUB_FILTERS.map((entry) => (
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
          <label className="rp-sort">
            <span>Sort</span>
            <select value={sort} aria-label="Sort projects" onChange={(event) => setSort(event.target.value as HubSort)}>
              {HUB_SORTS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </StickyHeader>

      {flash !== null && (
        <div className={`rp-flash${flash.ok ? '' : ' bad'}`} role="status">
          <Icon name={flash.ok ? 'check' : 'alert'} size={14} />
          <span>{flash.text}</span>
        </div>
      )}
      {repo.errors.length > 0 && (
        <div className="rp-warning" role="status">
          <Icon name="alert" size={14} />
          <span className="ellipsis" title={repo.errors.map((e) => `${e.root}: ${e.message}`).join('\n')}>
            Could not read {repo.errors[0]?.root}: {repo.errors[0]?.message}
            {repo.errors.length > 1 ? ` (+${repo.errors.length - 1} more)` : ''}
          </span>
        </div>
      )}

      {body}
    </div>
  );
}
