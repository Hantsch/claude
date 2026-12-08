/**
 * Main window shell: Inbox / Projects / Sessions / History / Settings (§8, CONCEPT §7, §11).
 *
 * The renderer is a pure view — it holds selection and filter state and nothing else. Every
 * derived value arrives over IPC already finished.
 */

import { Fragment, useEffect, useState } from 'react';
import type { AppState, InboxLater, ProjectView, SessionView } from '../shared/ipc.ts';
import { EMPTY_PROJECTS, EMPTY_STATE, api } from './api.ts';
import { HistoryView } from './components/HistoryView.tsx';
import { InboxView } from './components/InboxView.tsx';
import { ProjectsView } from './components/ProjectsView.tsx';
import { SessionDetailPane } from './components/SessionDetailPane.tsx';
import { SessionsView } from './components/SessionsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { hiddenIndicator } from './lib/hiddenSessions.ts';
import { NO_FILTER, inboxCounts, inboxItems, inboxLists, inboxProjects, type InboxFilter } from './lib/inboxModel.ts';

/**
 * The main window's tabs. Declared here and not taken from `api.ts`/`NavigateTarget`: those name
 * the three tabs that existed before Projects, and the main process now sends `projects` too.
 */
type MainTab = 'inbox' | 'projects' | 'sessions' | 'history' | 'settings';

const TABS: readonly MainTab[] = ['inbox', 'projects', 'sessions', 'history', 'settings'];

export function App(): React.JSX.Element {
  const [state, setState] = useState<AppState>(EMPTY_STATE);
  const [tab, setTab] = useState<MainTab>(initialTab());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  // The inbox: the cards come with the projects, the snoozes are the app's own.
  const [projects, setProjects] = useState<ProjectView[]>(EMPTY_PROJECTS);
  const [later, setLater] = useState<InboxLater>({});
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>(NO_FILTER);
  const [holdsJump, setHoldsJump] = useState(0);
  // Re-render on a slow beat so relative times ("3m ago") stay honest between events.
  const [, setClock] = useState(0);

  useEffect(() => {
    void api.getState().then(setState);
    const offState = api.onStateChanged(setState);
    void api.getProjects().then(setProjects);
    const offProjects = api.onProjectsChanged(setProjects);
    void api.getInboxLater().then(setLater);
    const offLater = api.onInboxLaterChanged(setLater);
    // "Show in Scrum Control" on a popover row arrives here: the tab to show and, with it,
    // the session to select. Landing on a row is the same act of looking at it as clicking
    // one, so it clears the tray badge for that session too (§6.5) — see `select` below.
    const offNavigate = api.onNavigate((target) => {
      setTab(target.tab);
      if (target.sessionId) {
        setSelectedId(target.sessionId);
        void api.acknowledge(target.sessionId);
      }
    });
    const timer = setInterval(() => setClock((value) => value + 1), 5_000);
    return () => {
      offState();
      offProjects();
      offLater();
      offNavigate();
      clearInterval(timer);
    };
  }, []);

  // A snooze ends on its own: the 5 s beat above re-reads the clock.
  const cards = inboxItems(projects, later, Date.now());
  const lists = inboxLists(cards);
  const counts = inboxCounts(lists);
  const cardProjects = inboxProjects(cards);
  // A project whose last card was closed is no filter any more.
  const shownFilter: InboxFilter = cardProjects.some((project) => project.key === inboxFilter.project)
    ? inboxFilter
    : { ...inboxFilter, project: '' };

  // Fall back to the most urgent session so the detail pane is useful without a click; the
  // list is already sorted by urgency (§6.5 order).
  const selected =
    state.sessions.find((session) => session.sessionId === selectedId) ?? state.sessions[0] ?? null;

  const activate = (session: SessionView): void => {
    void api.focusSession(session.sessionId);
  };

  // Selecting a row puts the session in the detail pane, which is exactly the moment the
  // user has looked at it — so that is what clears it from the tray badge (§6.5).
  const select = (session: SessionView): void => {
    setSelectedId(session.sessionId);
    if (!session.seen) void api.acknowledge(session.sessionId);
  };

  const hiddenBadge = hiddenIndicator(state.hidden);

  return (
    <div className="app">
      <div className="tabs">
        {TABS.map((name) => (
          <Fragment key={name}>
          <button
            type="button"
            className={tab === name ? 'active' : ''}
            title={name === 'inbox' ? `${counts.open} open card${counts.open === 1 ? '' : 's'}` : undefined}
            onClick={() => setTab(name)}
          >
            {name === 'sessions' ? `Sessions (${state.sessions.length})` : name[0]!.toUpperCase() + name.slice(1)}
            {name === 'inbox' && <span className={`ib-count${counts.open === 0 ? ' zero' : ''}`}>{counts.open}</span>}
          </button>
          {/* The cards that hold work, in amber on every tab: the window is where the user looks. */}
          {name === 'inbox' && counts.holding > 0 && (
            <button
              type="button"
              className="ib-holdcount"
              title="Go to the cards that hold work"
              onClick={() => {
                setTab('inbox');
                setInboxFilter({ ...NO_FILTER, holdsOnly: true });
                setHoldsJump((value) => value + 1);
              }}
            >
              ⚠ {counts.holding} hold{counts.holding === 1 ? 's' : ''} work
            </button>
          )}
          {name === 'sessions' && hiddenBadge && (
            <span className="meta" title={hiddenBadge.title}>
              · {hiddenBadge.text}
            </span>
          )}
          </Fragment>
        ))}
        <span className="spacer" />
        {tab === 'inbox' && cardProjects.length > 1 && (
          <select
            aria-label="Project"
            value={shownFilter.project}
            onChange={(event) => setInboxFilter({ ...inboxFilter, project: event.target.value })}
          >
            <option value="">all projects</option>
            {cardProjects.map((project) => (
              <option key={project.key} value={project.key}>
                {project.name}
              </option>
            ))}
          </select>
        )}
        {tab === 'sessions' && state.projects.length > 1 && (
          <select
            value={projectFilter ?? ''}
            onChange={(event) => setProjectFilter(event.target.value || null)}
          >
            <option value="">all projects</option>
            {state.projects.map((project) => (
              <option key={project.key} value={project.key}>
                {project.name}
              </option>
            ))}
          </select>
        )}
        <span className="meta">
          {state.attention > 0 ? `${state.attention} need attention · ` : ''}
          {state.indexingHistory ? 'indexing history…' : `${state.historyCount} in history`}
        </span>
        {state.attention > 0 && (
          <button
            type="button"
            title="Clear the tray badge for every session that is currently done or waiting, and take the settled ones out of the tray popover. A new status change brings them back."
            onClick={() => void api.dismissAll()}
          >
            Mark all as seen
          </button>
        )}
        <button type="button" onClick={() => void api.refresh()}>
          Refresh
        </button>
      </div>

      <div className="body">
        {tab === 'inbox' && (
          <InboxView lists={lists} filter={shownFilter} onFilter={setInboxFilter} holdsJump={holdsJump} />
        )}
        {tab === 'projects' && (
          <div className="pane list" style={{ borderRight: 'none' }}>
            <ProjectsView />
          </div>
        )}
        {tab === 'sessions' && (
          <>
            <div className="pane list">
              <SessionsView
                state={state}
                selectedId={selected?.sessionId ?? null}
                projectFilter={projectFilter}
                onSelect={select}
                onActivate={activate}
              />
            </div>
            <div className="pane detail">
              <SessionDetailPane session={selected} />
            </div>
          </>
        )}
        {tab === 'history' && (
          <div className="pane list" style={{ borderRight: 'none' }}>
            <HistoryView state={state} />
          </div>
        )}
        {tab === 'settings' && (
          <div className="pane list" style={{ borderRight: 'none' }}>
            <SettingsView />
          </div>
        )}
      </div>
    </div>
  );
}

function initialTab(): MainTab {
  const tab = new URLSearchParams(window.location.search).get('tab');
  return TABS.find((name) => name === tab) ?? 'projects';
}
