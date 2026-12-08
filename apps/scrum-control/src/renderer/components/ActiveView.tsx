/**
 * The Active view (CONCEPT §7): one compact row per project with an open VS Code window or a
 * live session - scrum projects first, then every other open folder - on a shared grid, each
 * expandable into its full card. Fed by `useAppData()`.
 */

import { useEffect, useState } from 'react';
import { useAppData } from '../data.tsx';
import { api } from '../api.ts';
import { parseExpanded } from '../lib/projectCard.ts';
import { activeSubtitle, hasUnseen } from '../lib/projectRows.ts';
import { ProjectCard } from './projects/ProjectCard.tsx';
import { EmptyState } from './ui/EmptyState.tsx';
import { Icon } from './ui/Icon.tsx';
import { ViewHeader } from './ui/ViewHeader.tsx';
import '../projects-view.css';

/** Where the expanded rows are remembered, so a view switch or a reopened window keeps them. */
const EXPANDED_KEY = 'scrum-control.projects.expanded';

function loadExpanded(): Set<string> {
  try {
    return parseExpanded(window.localStorage.getItem(EXPANDED_KEY));
  } catch {
    return new Set();
  }
}

function saveExpanded(keys: Set<string>): void {
  try {
    window.localStorage.setItem(EXPANDED_KEY, JSON.stringify([...keys]));
  } catch {
    /* storage unavailable: expansion simply does not survive */
  }
}

export function ActiveView(): React.JSX.Element {
  const { projects, projectsLoaded, now, navigate } = useAppData();
  const [expanded, setExpanded] = useState<Set<string>>(loadExpanded);
  const [error, setError] = useState<string | null>(null);
  const scrum = projects.filter((project) => project.section === 'scrum');
  const other = projects.filter((project) => project.section === 'other');

  useEffect(() => saveExpanded(expanded), [expanded]);
  const toggle = (key: string): void => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const anyOpen = projects.some((project) => expanded.has(project.key));
  const allOpen = projects.length > 0 && projects.every((project) => expanded.has(project.key));

  const rows = (list: typeof projects): React.JSX.Element[] =>
    list.map((project) => (
      <ProjectCard
        key={project.key}
        project={project}
        now={now}
        expanded={expanded.has(project.key)}
        onToggle={() => toggle(project.key)}
      />
    ));

  return (
    <div className="view">
      <ViewHeader title="Active" subtitle={activeSubtitle(projects)}>
        {hasUnseen(projects) && (
          <button
            type="button"
            className="btn small"
            title="Mark every waiting or finished session as seen"
            onClick={() => {
              setError(null);
              api.acknowledgeAll().catch((reason: unknown) => setError(String(reason)));
            }}
          >
            <Icon name="check" size={12} />
            Mark all as seen
          </button>
        )}
        {projects.length > 0 && (
          <div className="seg" role="group" aria-label="Expand or collapse the projects">
            <button type="button" className={allOpen ? 'on' : undefined} onClick={() => setExpanded(new Set(projects.map((p) => p.key)))}>
              Expand all
            </button>
            <button type="button" className={!anyOpen ? 'on' : undefined} onClick={() => setExpanded(new Set())}>
              Collapse all
            </button>
          </div>
        )}
      </ViewHeader>
      {error && <div className="pv-message" role="alert">{error}</div>}

      {projects.length === 0 ? (
        projectsLoaded ? (
          <EmptyState
            icon="pulse"
            title="Nothing is open right now"
            actions={
              <button type="button" className="btn primary" onClick={() => navigate({ tab: 'projects' })}>
                <Icon name="grid" />
                Go to Projects
              </button>
            }
          >
            A project appears here while a VS Code window is open on its folder or a Claude Code session
            runs in it. Open one from the Projects view to start.
          </EmptyState>
        ) : (
          <div className="empty">Loading projects…</div>
        )
      ) : (
        <div className="pv">
          {rows(scrum)}
          {other.length > 0 && (
            <>
              {scrum.length > 0 && <h2 className="pv-divider">Other</h2>}
              {rows(other)}
            </>
          )}
        </div>
      )}
    </div>
  );
}
