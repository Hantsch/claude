/**
 * The IPC contract (§3).
 *
 * The renderer is a pure view: all derivation happens in main and the renderer receives
 * finished view models. It has no filesystem access (`contextIsolation: true`,
 * `nodeIntegration: false`), so this file is the entire surface between the two worlds:
 * the projects (active ones and those of the repository folders), their cards, the settings,
 * the updates and the window controls of the frameless main window.
 *
 * Only `import type` from `core/` appears here — no core code is bundled into the renderer.
 */

import type { ActivityCell, ActivityDay, ActivityProject, ActivityReport } from '../core/activity/types.ts';
import type { AppSettings } from '../core/model/settings.ts';
import type { SessionStatus } from '../core/model/status.ts';
import type { ProjectSection, ProjectView } from '../core/projects/types.ts';
import type {
  CleanupItem,
  CleanupPlan,
  CleanupRequest,
  CleanupResult,
  DoneStoryView,
  MilestoneState,
  MilestoneView,
  ProjectDetail,
  ProjectScrumDetail,
  PrototypePageView,
  PrototypeRefusal,
  PrototypeView,
  RepoProject,
  RepoState,
  RootSuggestion,
  SprintState,
  SprintView,
  StorageKind,
  StoragePerKind,
  StorageSummary,
  StoryBlockView,
  StoryPageView,
  StorySectionKind,
  StorySectionView,
  StoryView,
} from '../core/repository/types.ts';
import type { ProjectScrumSummary, ScrumCard, ScrumNotificationToggles } from '../core/scrum/types.ts';
import type { ContextPressure, HostId, ProjectRef, SessionId, SessionView } from '../core/model/types.ts';

export type {
  ActivityCell,
  ActivityDay,
  ActivityProject,
  ActivityReport,
  AppSettings,
  CleanupItem,
  CleanupPlan,
  CleanupRequest,
  CleanupResult,
  ContextPressure,
  DoneStoryView,
  HostId,
  MilestoneState,
  MilestoneView,
  ProjectDetail,
  ProjectRef,
  ProjectScrumDetail,
  ProjectScrumSummary,
  ProjectSection,
  ProjectView,
  PrototypePageView,
  PrototypeRefusal,
  PrototypeView,
  RepoProject,
  RepoState,
  RootSuggestion,
  ScrumCard,
  ScrumNotificationToggles,
  SessionId,
  SessionStatus,
  SessionView,
  SprintState,
  SprintView,
  StorageKind,
  StoragePerKind,
  StorageSummary,
  StoryBlockView,
  StoryPageView,
  StorySectionKind,
  StorySectionView,
  StoryView,
};

/** The views of the main window, in the order of its navigation rail (Settings last). */
export type MainTab = 'inbox' | 'active' | 'projects' | 'stats' | 'settings';

/** How the window for a session was found — reported back so the UI can be honest (§7). */
export type FocusMethod = 'vscode' | 'process-chain' | 'none';

export interface FocusResult {
  ok: boolean;
  method: FocusMethod;
  /** True when foreground activation was refused and the taskbar button was flashed. */
  flashed: boolean;
  /** Window title or IDE name, when known. */
  target: string | null;
  /** Human-readable outcome, shown verbatim when `ok` is false. */
  message: string;
  /** Offered for copying when no window could be resolved (§7). */
  cwd: string;
}

/**
 * Payload of the `cc:navigate` message the main window listens on: which view to show and,
 * once it is there, what to select. An object rather than the bare tab string, so the parts
 * travel together — the window may still be opening when the request is made, and a second
 * message would race it.
 */
export interface NavigateTarget {
  tab: MainTab;
  /** Projects view: the project page to open. Inbox: the project to filter by. */
  projectKey: string | null;
  /** Inbox: the card to select, `<projectKey>#<cardId>`. */
  cardKey: string | null;
  /** Projects view: the story of `projectKey` whose page to open. */
  storyId: string | null;
}

/** What the custom title bar needs to know about the main window. */
export interface WindowState {
  maximized: boolean;
  focused: boolean;
}

/** Shape returned by `ShortcutManager.status()` (§main/shortcuts.ts). */
export interface ShortcutStatus {
  accelerator: string;
  registered: boolean;
  error: string | null;
}

/**
 * Outcome of registering `scrum-control://` with `app.setAsDefaultProtocolClient` (D4/D1 of
 * story 013) — a discriminated union rather than a formatted string, so a failure can be told
 * apart from a path by callers (e.g. Settings → Diagnostics). Defined here, not in
 * `main/toast-protocol.ts`, because this file is also part of the renderer's TS project
 * (`tsconfig.web.json`), which cannot reference anything under `main/`.
 */
export type ProtocolRegistration =
  | { state: 'registered'; path: string; args: string[] }
  | { state: 'failed'; path: string; reason: string }
  | { state: 'unsupported' };

/** What the last model-window refresh attempt in this process did. `'never'` = none yet. */
export type RefreshOutcome = 'ok' | 'failed' | 'never';

/**
 * Mirrors `core/context/windowSource.ts`'s `ModelWindowStatus` (story 005, D3) — duplicated
 * rather than imported because `core/context` touches the filesystem and network and is
 * therefore excluded from `tsconfig.web.json`'s boundary (see that file's own comment); this
 * file is also part of the renderer's TS project, same reasoning as `ProtocolRegistration`
 * above. Keep the two shapes in sync by hand.
 */
export interface ModelWindowStatus {
  enabled: boolean;
  entryCount: number;
  fetchedAt: number | null;
  ageMs: number | null;
  stale: boolean;
  lastOutcome: RefreshOutcome;
  lastAttemptAt: number | null;
  lastError?: string;
  source: string;
}

/**
 * Mirrors `core/updates/updateService.ts`'s `UpdateStatus` — duplicated for the same boundary
 * reason as `ModelWindowStatus` above: `core/updates` is not part of `tsconfig.web.json`. Keep
 * the two shapes in sync by hand (a type test in `updateService.test.ts` checks they match).
 */
export interface UpdateStatus {
  enabled: boolean;
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  /** `ready` = downloaded and verified; installs on quit, or now via "Install and restart". */
  phase: 'idle' | 'checking' | 'downloading' | 'ready';
  downloadPercent: number | null;
  readyVersion: string | null;
  checkedAt: number | null;
  lastOutcome: RefreshOutcome;
  lastError?: string;
  source: string;
}

/**
 * Mirrors `core/hosts/roots.ts`'s `HostRoot` - duplicated because that file spawns `wsl.exe` and
 * so cannot be part of the renderer's TS project. Keep the two shapes in sync by hand.
 */
export interface HostRootInfo {
  id: HostId;
  kind: 'windows' | 'wsl';
  /** Distro name for a WSL root, null for Windows. */
  distro: string | null;
  /** The directory Claude Code state is read from. */
  claudeDir: string;
}

/**
 * An answer to a card (CONCEPT §11): an option of a `decide` card, `Done` for a `do` or `look`
 * card, each with an optional note, or free text. Mirrors the parser's `CardReply`
 * (`plugins/scrum-cockpit/hooks/scan.ts`), which the renderer's TS project cannot reference;
 * main checks what arrives (`toReply`) before it reaches the parser.
 */
export type CardReply = { option: number; note?: string } | { isDone: true; note?: string } | { text: string };

/** What answering, reopening or discussing a card reports back. */
export interface CardActionResult {
  ok: boolean;
  /** Human-readable outcome, shown verbatim. */
  message: string;
}

/** The cards snoozed with "Later": `<projectKey>#<cardId>` to the time the snooze ends (ms). */
export type InboxLater = Record<string, number>;

/** What `openProjectFolder` and `openInVsCode` report back. */
export interface ProjectActionResult {
  ok: boolean;
  /** Human-readable outcome, shown verbatim when `ok` is false. */
  message: string;
}

export interface DiagnosticsInfo {
  claudeDir: string;
  adapterId: string;
  appVersion: string;
  electronVersion: string;
  /** Whether native window focus is available (koffi loaded) — §7. */
  focusBackend: string;
  platform: string;
  /**
   * The exe path registered for `scrum-control://` toast buttons (D4/D5) — e.g. Jump or Mute
   * this session on Windows. Lets a user tell whether it still points at an exe that has since
   * moved or been deleted.
   */
  protocolTarget: ProtocolRegistration;
  /** Status of the opt-in exact-context-window table (story 005, D3/D6). Null with no data dir. */
  modelWindows: ModelWindowStatus | null;
  /** Status of the self-update. Null where no update is possible (dev, unpackaged). */
  updates: UpdateStatus | null;
}

export const IPC = {
  // renderer → main (invoke)
  getProjects: 'cc:get-projects',
  getRepository: 'cc:get-repository',
  refreshRepository: 'cc:refresh-repository',
  getProjectDetail: 'cc:get-project-detail',
  focusProject: 'cc:focus-project',
  openInVsCode: 'cc:open-in-vscode',
  openProjectFolder: 'cc:open-project-folder',
  focusSession: 'cc:focus-session',
  acknowledge: 'cc:acknowledge',
  acknowledgeAll: 'cc:acknowledge-all',
  getSettings: 'cc:get-settings',
  setSettings: 'cc:set-settings',
  resetSettings: 'cc:reset-settings',
  getShortcutStatus: 'cc:get-shortcut-status',
  pickFolder: 'cc:pick-folder',
  refresh: 'cc:refresh',
  copyText: 'cc:copy-text',
  diagnostics: 'cc:diagnostics',
  quit: 'cc:quit',
  windowMinimize: 'cc:window-minimize',
  windowToggleMaximize: 'cc:window-toggle-maximize',
  windowClose: 'cc:window-close',
  getWindowState: 'cc:get-window-state',
  refreshModelWindows: 'cc:refresh-model-windows',
  refreshUpdateCheck: 'cc:refresh-update-check',
  installUpdate: 'cc:install-update',
  getHostRoots: 'cc:get-host-roots',
  answerCard: 'cc:answer-card',
  reopenCard: 'cc:reopen-card',
  discussCard: 'cc:discuss-card',
  getInboxLater: 'cc:get-inbox-later',
  setCardLater: 'cc:set-card-later',
  getCardEvidence: 'cc:get-card-evidence',
  openCardEvidence: 'cc:open-card-evidence',
  getActivity: 'cc:get-activity',
  refreshActivity: 'cc:refresh-activity',
  getFavourites: 'cc:get-favourites',
  setFavourite: 'cc:set-favourite',
  getStory: 'cc:get-story',
  getDoneStories: 'cc:get-done-stories',
  openStoryFile: 'cc:open-story-file',
  openPrototype: 'cc:open-prototype',
  getCleanupPlan: 'cc:get-cleanup-plan',
  cleanUpProject: 'cc:clean-up-project',
  getBridge: 'cc:get-bridge',
  changeBridge: 'cc:change-bridge',
  markBridgeProject: 'cc:mark-bridge-project',
  fetchBridgeIdeas: 'cc:fetch-bridge-ideas',

  // main → renderer (send)
  settingsChanged: 'cc:settings-changed',
  shortcutStatusChanged: 'cc:shortcut-status',
  projectsChanged: 'cc:projects-changed',
  repositoryChanged: 'cc:repository-changed',
  updateStatusChanged: 'cc:update-status',
  inboxLaterChanged: 'cc:inbox-later-changed',
  activityChanged: 'cc:activity-changed',
  favouritesChanged: 'cc:favourites-changed',
  bridgeChanged: 'cc:bridge-changed',
  windowStateChanged: 'cc:window-state',
  navigate: 'cc:navigate',
  prototypeRefused: 'cc:prototype-refused',
} as const;

/** A project the bridge could report: found in the development folders and using ai-scrum. */
export interface BridgeProjectRow {
  key: string;
  name: string;
  /** Reported to the court. Off by default. */
  ticked: boolean;
  /** Marked sensitive: the court treats it as one (an employer's repository, say). */
  sensitive: boolean;
}

/** What Settings shows of the bridge. The key never travels to the renderer. */
export interface BridgeView {
  address: string;
  enabled: boolean;
  hasKey: boolean;
  /** False when the system has no protected storage: a key is then refused, never kept in the clear. */
  canKeepKey: boolean;
  /** The last successful report (ms since the epoch) and the last error, in words. */
  lastOkAt: number | null;
  lastError: string | null;
  projects: BridgeProjectRow[];
  ideas: BridgeIdeasView;
}

/** A project an idea could not be written into, and why; the idea stays released at court. */
export interface BridgeIdeaProblem {
  project: string;
  reason: string;
}

/** How fetching the court's released ideas went since the app started. */
export interface BridgeIdeasView {
  /** The last fetch that reached the court (ms since the epoch). */
  lastAt: number | null;
  /** Ideas written into projects since the app started. */
  arrived: number;
  /** The reason of the last fetch's failure, when it did not reach the court. */
  error: string | null;
  problems: BridgeIdeaProblem[];
}

export interface BridgeChange {
  address?: string;
  enabled?: boolean;
  /** A new key, or `null` to forget it. */
  key?: string | null;
}

export interface BridgeMark {
  ticked?: boolean;
  sensitive?: boolean;
}

export interface BridgeResult {
  ok: boolean;
  message: string | null;
  view: BridgeView;
}

/** Shape exposed on `window.claudeControl` by the preload script. */
export interface RendererApi {
  // projects
  /** The active projects: those with an open VS Code window or a live session (CONCEPT section 3). */
  getProjects(): Promise<ProjectView[]>;
  onProjectsChanged(listener: (projects: ProjectView[]) => void): () => void;
  /** The projects of the configured repository folders. */
  getRepository(): Promise<RepoState>;
  /** Runs a refresh and resolves with its result. */
  refreshRepository(): Promise<RepoState>;
  onRepositoryChanged(listener: (state: RepoState) => void): () => void;
  /** A fresh read of one project, active or from a repository folder; null for an unknown key. */
  getProjectDetail(key: string): Promise<ProjectDetail | null>;
  /** Brings the project's VS Code window forward (by pid and title). */
  focusProject(key: string): Promise<FocusResult>;
  /** Brings the project's VS Code window forward, or starts VS Code on its folder. */
  openInVsCode(key: string): Promise<ProjectActionResult>;
  /** Opens the project's folder in Explorer. */
  openProjectFolder(key: string): Promise<ProjectActionResult>;
  /** One story of a project, read fresh: its sections as blocks and its prototypes. Null for an unknown project or id. */
  getStory(key: string, storyId: string): Promise<StoryPageView | null>;
  /** The project's finished stories, newest first, from `done/INDEX.md`. */
  getDoneStories(key: string): Promise<DoneStoryView[]>;
  /** Opens the story's file with the system's program for it. */
  openStoryFile(key: string, storyId: string): Promise<ProjectActionResult>;
  /** Opens a prototype of a story in the system's browser: the page at `pageIndex`, else its folder or record. */
  openPrototype(key: string, storyId: string, prototypeId: string, pageIndex: number): Promise<ProjectActionResult>;
  /** What a cleanup could remove from the project's ai-scrum files right now; null without ai-scrum. */
  getCleanupPlan(key: string): Promise<CleanupPlan | null>;
  /** Moves the chosen history to the bin. Nothing is removed that the plan did not list. */
  cleanUpProject(key: string, request: CleanupRequest): Promise<CleanupResult>;
  /** The keys of the projects starred in the Projects view. Kept in the app, never written to a project. */
  getFavourites(): Promise<string[]>;
  setFavourite(key: string, isFavourite: boolean): Promise<string[]>;
  onFavouritesChanged(listener: (keys: string[]) => void): () => void;

  // bridge to the court (CONCEPT §15)
  /** The bridge's settings and the projects it could report; the key itself is never in it. */
  getBridge(): Promise<BridgeView>;
  /** Changes the address, the switch or the key (`null` removes it); the answer says why a change was refused. */
  changeBridge(change: BridgeChange): Promise<BridgeResult>;
  /** Ticks a project for the bridge, or marks it sensitive. Kept in the app, never written to a project. */
  markBridgeProject(key: string, mark: BridgeMark): Promise<BridgeView>;
  /** Reports now and fetches the ideas the court released; the answer is the view after it. */
  fetchBridgeIdeas(): Promise<BridgeView>;
  onBridgeChanged(listener: (view: BridgeView) => void): () => void;

  // activity
  /** What the session logs say: the Statistics view's numbers and each project's last activity. */
  getActivity(): Promise<ActivityReport>;
  /** Looks at the session logs again unless that just happened; the result arrives as a change. */
  refreshActivity(): Promise<void>;
  /** Pushed while the logs are read, and whenever the report changed. */
  onActivityChanged(listener: (report: ActivityReport) => void): () => void;

  // sessions
  focusSession(id: SessionId): Promise<FocusResult>;
  /** Mark one session as seen in its current status, clearing it from the attention count. */
  acknowledge(id: SessionId): Promise<void>;
  /** Mark every live session as seen. */
  acknowledgeAll(): Promise<void>;

  // cards
  /**
   * Answers a card: writes the reply under `## Answer` of the card's file and sets
   * `status: answered`. One of the two writes the app makes into a project (CONCEPT §11; the other is the intake file, §15).
   */
  answerCard(projectKey: string, cardId: string, reply: CardReply): Promise<CardActionResult>;
  /** Takes an answer back: `status: open`, `## Answer` empty again. */
  reopenCard(projectKey: string, cardId: string): Promise<CardActionResult>;
  /** Brings the project's VS Code window forward (or starts VS Code) and copies a line that names the card. */
  discussCard(projectKey: string, cardId: string): Promise<CardActionResult>;
  /** The cards snoozed with "Later". Kept in the app, never written to a project. */
  getInboxLater(): Promise<InboxLater>;
  setCardLater(projectKey: string, cardId: string, isLater: boolean): Promise<InboxLater>;
  /** A screenshot a card names as evidence, as a data URL; null when it is none or too large. */
  getCardEvidence(projectKey: string, cardId: string, index: number): Promise<string | null>;
  /** Opens an evidence file of a card with its default app. */
  openCardEvidence(projectKey: string, cardId: string, index: number): Promise<CardActionResult>;
  onInboxLaterChanged(listener: (later: InboxLater) => void): () => void;

  // settings
  getSettings(): Promise<AppSettings>;
  setSettings(settings: AppSettings): Promise<AppSettings>;
  resetSettings(): Promise<AppSettings>;
  onSettingsChanged(listener: (settings: AppSettings) => void): () => void;
  getShortcutStatus(): Promise<ShortcutStatus>;
  onShortcutStatusChanged(listener: (status: ShortcutStatus) => void): () => void;
  /** A native folder dialog; null when cancelled. */
  pickFolder(): Promise<string | null>;

  // updates and diagnostics
  diagnostics(): Promise<DiagnosticsInfo>;
  /** The Claude state roots in use, Windows first - for Settings -> Diagnostics. */
  getHostRoots(): Promise<HostRootInfo[]>;
  /** Forces an immediate fetch of the exact-context-window table (Settings toggle, D6). */
  refreshModelWindows(): Promise<ModelWindowStatus | null>;
  /** Forces an immediate self-update check (Settings). Resolves once a download it started is done. */
  refreshUpdateCheck(): Promise<UpdateStatus | null>;
  /** Quits, installs the downloaded update and restarts. False when nothing is downloaded. */
  installUpdate(): Promise<boolean>;
  /** Check and download progress, pushed by main. */
  onUpdateStatusChanged(listener: (status: UpdateStatus) => void): () => void;

  // app and window
  /** Re-reads sessions, the active projects' scrum state and the repository. */
  refresh(): Promise<void>;
  copyText(text: string): Promise<void>;
  quit(): Promise<void>;
  windowMinimize(): Promise<void>;
  windowToggleMaximize(): Promise<void>;
  windowClose(): Promise<void>;
  getWindowState(): Promise<WindowState>;
  onWindowStateChanged(listener: (state: WindowState) => void): () => void;
  /** Main asks the window to show a view (and select something in it). */
  onNavigate(listener: (target: NavigateTarget) => void): () => void;
  /** A link out of a prototype was not followed; the frame that used it is empty now. */
  onPrototypeRefused(listener: (refusal: PrototypeRefusal) => void): () => void;
}
