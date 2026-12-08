/**
 * The IPC contract (§3).
 *
 * The renderer is a pure view: all derivation happens in main and the renderer receives
 * finished view models. It has no filesystem access (`contextIsolation: true`,
 * `nodeIntegration: false`), so this file is the entire surface between the two worlds.
 *
 * Only `import type` from `core/` appears here — no core code is bundled into the renderer.
 */

import type { AppSettings } from '../core/model/settings.ts';
import type { SessionStatus, TrayState } from '../core/model/status.ts';
import type { ProjectSection, ProjectView, TrayProjectsState, TrayTile } from '../core/projects/types.ts';
import type { ProjectScrumSummary, ScrumCard, ScrumNotificationToggles } from '../core/scrum/types.ts';
import type { ProjectGroup } from '../core/state/aggregate.ts';
import type {
  ContextPressure,
  HiddenCause,
  HiddenSessions,
  HistoryEntry,
  HistoryQuery,
  HostId,
  ProjectRef,
  SessionDetail,
  SessionId,
  SessionRun,
  SessionView,
  SubagentMetrics,
  SubagentNode,
} from '../core/model/types.ts';

export type {
  AppSettings,
  ContextPressure,
  HiddenCause,
  HiddenSessions,
  HistoryEntry,
  HistoryQuery,
  HostId,
  ProjectGroup,
  ProjectRef,
  ProjectScrumSummary,
  ProjectSection,
  ProjectView,
  ScrumCard,
  ScrumNotificationToggles,
  SessionDetail,
  SessionId,
  SessionRun,
  SessionStatus,
  SessionView,
  SubagentMetrics,
  SubagentNode,
  TrayProjectsState,
  TrayState,
  TrayTile,
};

/** Everything the UI needs to render the live surfaces. Structured-clone safe. */
export interface AppState {
  sessions: SessionView[];
  /** What the tray surfaces show — in flight, unacknowledged, or recent (§6.5). */
  traySessions: SessionView[];
  groups: ProjectGroup[];
  trayState: TrayState;
  attention: number;
  projects: ProjectRef[];
  at: number;
  indexingHistory: boolean;
  historyCount: number;
  /** Live sessions the list filters removed — so a count can say what is not on screen. */
  hidden: HiddenSessions;
}

export interface HistoryPage {
  entries: HistoryEntry[];
  total: number;
  indexing: boolean;
}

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
 * Payload of the `cc:navigate` message the main window listens on: which tab to show and,
 * for "Show in Claude Control" on a popover row, which session to select once it is there.
 * An object rather than the bare tab string it used to be, so the two travel together — the
 * window may still be opening when the request is made, and a second message would race it.
 */
export interface NavigateTarget {
  tab: 'inbox' | 'projects' | 'sessions' | 'history' | 'settings';
  /** Session to select on arrival; `null` leaves the current selection alone. */
  sessionId: SessionId | null;
}

/** Shape returned by `ShortcutManager.status()` (§main/shortcuts.ts). */
export interface ShortcutStatus {
  accelerator: string;
  registered: boolean;
  error: string | null;
}

/**
 * Outcome of registering `claude-control://` with `app.setAsDefaultProtocolClient` (D4/D1 of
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

/** What `openProjectFolder` reports back. */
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
   * The exe path registered for `claude-control://` toast buttons (D4/D5) — e.g. Jump or Mute
   * this session on Windows. Lets a user tell whether it still points at an exe that has since
   * moved or been deleted.
   */
  protocolTarget: ProtocolRegistration;
  /** Status of the opt-in exact-context-window table (story 005, D3/D6). Null with no data dir. */
  modelWindows: ModelWindowStatus | null;
  /** Status of the opt-in self-update. Null where no update is possible (dev, unpackaged). */
  updates: UpdateStatus | null;
}

export const IPC = {
  // renderer → main (invoke)
  getState: 'cc:get-state',
  getHistory: 'cc:get-history',
  getDetail: 'cc:get-detail',
  focusSession: 'cc:focus-session',
  acknowledge: 'cc:acknowledge',
  acknowledgeAll: 'cc:acknowledge-all',
  dismiss: 'cc:dismiss',
  dismissAll: 'cc:dismiss-all',
  setSessionMuted: 'cc:set-session-muted',
  getSettings: 'cc:get-settings',
  setSettings: 'cc:set-settings',
  resetSettings: 'cc:reset-settings',
  getShortcutStatus: 'cc:get-shortcut-status',
  refresh: 'cc:refresh',
  reindexHistory: 'cc:reindex-history',
  copyText: 'cc:copy-text',
  revealPath: 'cc:reveal-path',
  openMainWindow: 'cc:open-main-window',
  openSessionDetail: 'cc:open-session-detail',
  closeDetailWindow: 'cc:close-detail-window',
  closePopover: 'cc:close-popover',
  diagnostics: 'cc:diagnostics',
  quit: 'cc:quit',
  refreshModelWindows: 'cc:refresh-model-windows',
  refreshUpdateCheck: 'cc:refresh-update-check',
  installUpdate: 'cc:install-update',
  getProjects: 'cc:get-projects',
  focusProject: 'cc:focus-project',
  openProjectFolder: 'cc:open-project-folder',
  getHostRoots: 'cc:get-host-roots',
  answerCard: 'cc:answer-card',
  reopenCard: 'cc:reopen-card',
  discussCard: 'cc:discuss-card',
  getInboxLater: 'cc:get-inbox-later',
  setCardLater: 'cc:set-card-later',
  getCardEvidence: 'cc:get-card-evidence',
  openCardEvidence: 'cc:open-card-evidence',

  // main → renderer (send)
  stateChanged: 'cc:state-changed',
  historyChanged: 'cc:history-changed',
  settingsChanged: 'cc:settings-changed',
  shortcutStatusChanged: 'cc:shortcut-status',
  projectsChanged: 'cc:projects-changed',
  updateStatusChanged: 'cc:update-status',
  inboxLaterChanged: 'cc:inbox-later-changed',
} as const;

/** Shape exposed on `window.claudeControl` by the preload script. */
export interface RendererApi {
  getState(): Promise<AppState>;
  getHistory(query: HistoryQuery): Promise<HistoryPage>;
  getDetail(id: SessionId): Promise<SessionDetail>;
  focusSession(id: SessionId): Promise<FocusResult>;
  /** Mark one session as seen in its current status, clearing it from the tray badge. */
  acknowledge(id: SessionId): Promise<void>;
  /** Mark every live session as seen. */
  acknowledgeAll(): Promise<void>;
  /**
   * "Mark as seen" from the popover: acknowledge the session *and* take it off the tray
   * surfaces right away, until it produces news again.
   */
  dismiss(id: SessionId): Promise<void>;
  /** "Mark all as seen" — `dismiss` for every live session. */
  dismissAll(): Promise<void>;
  /** Mute or unmute toast notifications for one session (§6.6). */
  setSessionMuted(id: SessionId, muted: boolean): Promise<void>;
  getSettings(): Promise<AppSettings>;
  setSettings(settings: AppSettings): Promise<AppSettings>;
  resetSettings(): Promise<AppSettings>;
  getShortcutStatus(): Promise<ShortcutStatus>;
  refresh(): Promise<void>;
  reindexHistory(): Promise<void>;
  copyText(text: string): Promise<void>;
  revealPath(path: string): Promise<void>;
  /** `sessionId` selects that session in the Sessions tab once the window is up. */
  openMainWindow(tab?: 'inbox' | 'projects' | 'sessions' | 'history' | 'settings', sessionId?: SessionId): Promise<void>;
  openSessionDetail(id: SessionId): Promise<void>;
  closeDetailWindow(): Promise<void>;
  closePopover(): Promise<void>;
  diagnostics(): Promise<DiagnosticsInfo>;
  quit(): Promise<void>;
  /** Forces an immediate fetch of the exact-context-window table (Settings toggle, D6). */
  refreshModelWindows(): Promise<ModelWindowStatus | null>;
  /** Forces an immediate self-update check (Settings). Resolves once a download it started is done. */
  refreshUpdateCheck(): Promise<UpdateStatus | null>;
  /** Quits, installs the downloaded update and restarts. False when nothing is downloaded. */
  installUpdate(): Promise<boolean>;
  /** Check and download progress, pushed by main. */
  onUpdateStatusChanged(listener: (status: UpdateStatus) => void): () => void;
  /** The overview's projects: scrum projects first, then the rest (CONCEPT section 3). */
  getProjects(): Promise<ProjectView[]>;
  /** Brings the project's VS Code window forward (by pid and title). */
  focusProject(key: string): Promise<FocusResult>;
  /** Opens the project's folder in Explorer. */
  openProjectFolder(key: string): Promise<ProjectActionResult>;
  /** The Claude state roots in use, Windows first - for Settings -> Diagnostics. */
  getHostRoots(): Promise<HostRootInfo[]>;
  /**
   * Answers a card: writes the reply under `## Answer` of the card's file and sets
   * `status: answered`. The one write the app makes into a project (CONCEPT §11).
   */
  answerCard(projectKey: string, cardId: string, reply: CardReply): Promise<CardActionResult>;
  /** Takes an answer back: `status: open`, `## Answer` empty again. */
  reopenCard(projectKey: string, cardId: string): Promise<CardActionResult>;
  /** Brings the project's VS Code window forward and copies a line that names the card. */
  discussCard(projectKey: string, cardId: string): Promise<CardActionResult>;
  /** The cards snoozed with "Later". Kept in the app, never written to a project. */
  getInboxLater(): Promise<InboxLater>;
  setCardLater(projectKey: string, cardId: string, isLater: boolean): Promise<InboxLater>;
  /** A screenshot a card names as evidence, as a data URL; null when it is none or too large. */
  getCardEvidence(projectKey: string, cardId: string, index: number): Promise<string | null>;
  /** Opens an evidence file of a card with its default app. */
  openCardEvidence(projectKey: string, cardId: string, index: number): Promise<CardActionResult>;
  onInboxLaterChanged(listener: (later: InboxLater) => void): () => void;
  onProjectsChanged(listener: (projects: ProjectView[]) => void): () => void;
  onStateChanged(listener: (state: AppState) => void): () => void;
  onHistoryChanged(listener: (info: { count: number; done: boolean }) => void): () => void;
  onSettingsChanged(listener: (settings: AppSettings) => void): () => void;
  onShortcutStatusChanged(listener: (status: ShortcutStatus) => void): () => void;
}
