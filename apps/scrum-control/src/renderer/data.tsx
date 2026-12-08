/**
 * The window's data, in one place. `AppDataProvider` is the only code that subscribes to main
 * (projects, repository, snoozed cards, window state, update status, navigation); the views
 * read the finished values with `useAppData()` and hold nothing but what is on their screen.
 *
 * The repository is re-read when it is stale: once on mount, and when the window regains focus
 * more than a minute after the last scan, so a project created meanwhile shows up without a
 * click.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  InboxLater,
  MainTab,
  NavigateTarget,
  ProjectView,
  RepoState,
  UpdateStatus,
  WindowState,
} from '../shared/ipc.ts';
import { api } from './api.ts';

export const VIEWS: readonly MainTab[] = ['inbox', 'active', 'projects', 'settings'];

/** Where the current view is remembered, so a reopened window lands where it was left. */
export const VIEW_KEY = 'scrum-control.view';

/** A repository scan older than this is refreshed on mount and on window focus. */
export const REPO_STALE_MS = 60_000;

const EMPTY_REPO: RepoState = { roots: [], suggestions: [], projects: [], scanning: false, scannedAt: null, errors: [] };

export interface AppData {
  /** The active projects: an open VS Code window or a live session. */
  projects: ProjectView[];
  /** False until the first answer of `getProjects()`, so a view can tell "empty" from "loading". */
  projectsLoaded: boolean;
  /** The projects of the repository folders. */
  repo: RepoState;
  /** Cards snoozed with "Later", by `<projectKey>#<cardId>`. */
  later: InboxLater;
  /** The clock, on a 5 s beat: relative times stay honest between events. */
  now: number;
  view: MainTab;
  /** What the last `navigate` asked for: the project page to open, the card to select. */
  target: NavigateTarget;
  navigate: (target: Partial<NavigateTarget> & { tab: MainTab }) => void;
  windowState: WindowState;
  /** The self-update; null where no update is possible (dev run) or before the first answer. */
  update: UpdateStatus | null;
  version: string;
}

const AppDataContext = createContext<AppData | null>(null);

export function useAppData(): AppData {
  const value = useContext(AppDataContext);
  if (value === null) throw new Error('useAppData() outside AppDataProvider');
  return value;
}

const isView = (value: unknown): value is MainTab => VIEWS.some((view) => view === value);

/** `?tab=` when valid, else the remembered view, else Active. */
export function initialView(search: string, storage: Pick<Storage, 'getItem'> | null): MainTab {
  const tab = new URLSearchParams(search).get('tab');
  if (isView(tab)) return tab;
  let remembered: string | null = null;
  try {
    remembered = storage?.getItem(VIEW_KEY) ?? null;
  } catch {
    /* storage unavailable: no memory */
  }
  return isView(remembered) ? remembered : 'active';
}

function remember(view: MainTab): void {
  try {
    window.localStorage.setItem(VIEW_KEY, view);
  } catch {
    /* storage unavailable: the view is simply not remembered */
  }
}

export function AppDataProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [projects, setProjects] = useState<ProjectView[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [repo, setRepo] = useState<RepoState>(EMPTY_REPO);
  const [later, setLater] = useState<InboxLater>({});
  const [now, setNow] = useState(() => Date.now());
  const [windowState, setWindowState] = useState<WindowState>({ maximized: false, focused: true });
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  const [version, setVersion] = useState('');
  const [view, setView] = useState<MainTab>(() => initialView(window.location.search, window.localStorage));
  const [target, setTarget] = useState<NavigateTarget>(() => ({ tab: view, projectKey: null, cardKey: null }));

  const navigate = useCallback((next: Partial<NavigateTarget> & { tab: MainTab }): void => {
    if (!isView(next.tab)) return;
    setView(next.tab);
    setTarget({ projectKey: null, cardKey: null, ...next });
    remember(next.tab);
  }, []);

  // The repository state as the focus listener sees it, and one refresh at a time.
  const repoRef = useRef(repo);
  repoRef.current = repo;
  const refreshing = useRef(false);

  useEffect(() => {
    const refreshIfStale = (): void => {
      const scannedAt = repoRef.current.scannedAt;
      if (refreshing.current || repoRef.current.scanning) return;
      if (scannedAt !== null && Date.now() - scannedAt <= REPO_STALE_MS) return;
      refreshing.current = true;
      void api.refreshRepository().then(setRepo).catch(() => undefined).finally(() => {
        refreshing.current = false;
      });
    };

    void api.getProjects().then((list) => {
      setProjects(list);
      setProjectsLoaded(true);
    });
    const offProjects = api.onProjectsChanged((list) => {
      setProjects(list);
      setProjectsLoaded(true);
    });
    void api.getRepository().then((state) => {
      setRepo(state);
      repoRef.current = state;
      refreshIfStale();
    });
    const offRepo = api.onRepositoryChanged(setRepo);
    void api.getInboxLater().then(setLater);
    const offLater = api.onInboxLaterChanged(setLater);
    void api.getWindowState().then(setWindowState);
    const offWindow = api.onWindowStateChanged(setWindowState);
    void api.diagnostics().then((info) => {
      setVersion(info.appVersion);
      setUpdate((current) => current ?? info.updates);
    });
    const offUpdate = api.onUpdateStatusChanged(setUpdate);
    const offNavigate = api.onNavigate(navigate);

    window.addEventListener('focus', refreshIfStale);
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => {
      offProjects();
      offRepo();
      offLater();
      offWindow();
      offUpdate();
      offNavigate();
      window.removeEventListener('focus', refreshIfStale);
      clearInterval(timer);
    };
  }, [navigate]);

  const value = useMemo<AppData>(
    () => ({ projects, projectsLoaded, repo, later, now, view, target, navigate, windowState, update, version }),
    [projects, projectsLoaded, repo, later, now, view, target, navigate, windowState, update, version],
  );
  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}
