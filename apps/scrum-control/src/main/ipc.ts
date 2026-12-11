/**
 * IPC handlers (§3). The renderer asks; main answers with finished view models. Nothing
 * here accepts a path or a command from the renderer: a project is named by its key and
 * resolved in main's own lists (`projectOf`: the active projects first, then the repository), a
 * card by its project key and its id, evidence by its place in the card's list (CONCEPT §11).
 * The one path that crosses is the one `pickFolder` returns.
 */

import { relative, resolve } from 'node:path';
import { BrowserWindow, app, clipboard, dialog, ipcMain, shell } from 'electron';
import type { ActivityService } from '../core/activity/service.ts';
import type { WindowSource } from '../core/context/windowSource.ts';
import type { UpdateService } from '../core/updates/updateService.ts';
import type { ControlEngine } from '../core/engine.ts';
import type { HostRoot } from '../core/hosts/roots.ts';
import type { ProjectsService } from '../core/projects/service.ts';
import type { RepositoryService } from '../core/repository/service.ts';
import type { SessionId } from '../core/model/types.ts';
import type { PrototypeServer } from '../core/prototypes/server.ts';
import { storyView } from '../core/repository/story.ts';
import { answerCard, evidenceFile, insideProject, readEvidenceImage, reopenCard, toReply, type CardTarget } from './cards.ts';
import { cleanupPlan, removeHistory, toCleanupRequest } from './cleanup.ts';
import type { BridgeReporter } from './bridge.ts';
import type { BridgeStore } from './bridgeStore.ts';
import type { FavouritesStore } from './favouritesStore.ts';
import { inboxKey, type InboxStore } from './inboxStore.ts';
import {
  IPC,
  type ActivityReport,
  type CardActionResult,
  type CleanupPlan,
  type CleanupResult,
  type BridgeChange,
  type BridgeMark,
  type BridgeResult,
  type BridgeView,
  type DiagnosticsInfo,
  type DoneStoryView,
  type FocusResult,
  type HostRootInfo,
  type InboxLater,
  type ProjectActionResult,
  type ProjectDetail,
  type RepoState,
  type ScrumCard,
  type StoryPageView,
  type WindowState,
} from '../shared/ipc.ts';
import type { Focuser } from './focus/focuser.ts';
import type { SettingsStore } from './settings.ts';
import type { ShortcutManager } from './shortcuts.ts';
import type { ProtocolRegistration } from './toast-protocol.ts';
import { launchVsCode } from './vscode.ts';
import type { WindowManager } from './windows.ts';

export interface IpcDeps {
  engine: ControlEngine;
  settings: SettingsStore;
  focuser: Focuser;
  windows: WindowManager;
  shortcutManager: ShortcutManager;
  claudeDir: string;
  adapterId: string;
  focusSession: (id: SessionId) => Promise<FocusResult>;
  quit: () => void;
  protocolRegistration: ProtocolRegistration;
  /** Null when no data dir was supplied (story 005, D6) — no fetch is possible, only an estimate. */
  windowSource: WindowSource | null;
  /** Null unless this is a packaged Windows install — no update is possible otherwise. */
  updater: UpdateService | null;
  /** The active projects: an open VS Code window or a live session. */
  projects: ProjectsService;
  /** The projects of the configured repository folders. */
  repository: RepositoryService;
  /** The Claude state roots in use right now, Windows first. */
  hostRoots: () => HostRoot[];
  focusProject: (key: string) => Promise<FocusResult>;
  /** The cards snoozed with "Later". */
  inbox: InboxStore;
  /** Called after the snoozed cards changed, so the taskbar count can follow. */
  onInboxChanged?: () => void;
  /** What the session logs say about the owner's work. */
  activity: ActivityService;
  /** The projects starred in the Projects view. */
  favourites: FavouritesStore;
  bridge: BridgeStore;
  /** Fetches the released ideas on the owner's request. */
  bridgeReporter: Pick<BridgeReporter, 'fetchNow'>;
  /** Hands out the addresses the window loads prototype pages from. */
  prototypes: PrototypeServer;
}

/** A pass over the session logs younger than this answers a view that asks for a fresh one. */
const ACTIVITY_FRESH_MS = 30_000;

/** A project as the handlers see it, whichever list it came from. */
interface KnownProject {
  key: string;
  path: string;
  name: string;
  /** A VS Code window is open on it: only an active project has one. */
  hasWindow: boolean;
  /** One of its sessions is working right now. */
  isWorking: boolean;
  cards: ScrumCard[];
}

/** What Settings shows of the bridge: the store's state and the projects of the repository that use ai-scrum. */
export function bridgeViewOf(bridge: BridgeStore, repository: Pick<RepositoryService, 'getState'>): BridgeView {
  return bridge.view(repository.getState().projects.filter((project) => project.hasScrum).map((project) => ({ key: project.key, name: project.name })));
}

export function registerIpc(deps: IpcDeps): void {
  // Re-read at once after the app changed something in a project, also after a refusal: what
  // was on screen was stale then.
  const rereadProject = async (path: string): Promise<void> => {
    await Promise.all([deps.projects.refreshProject(path), deps.repository.refreshProject(path)]);
  };

  // The one lookup of a project key: the active projects first (their state is the watched one),
  // then the repository. The renderer only ever names a project by this key.
  const projectOf = (key: unknown): KnownProject | undefined => {
    if (typeof key !== 'string') return undefined;
    const active = deps.projects.getProject(key);
    if (active) {
      return {
        key: active.key,
        path: active.path,
        name: active.name,
        hasWindow: active.hasWindow,
        isWorking: active.sessions.some((session) => session.status === 'working'),
        cards: active.scrum?.cards ?? [],
      };
    }
    const repo = deps.repository.getProject(key);
    if (repo) return { key: repo.key, path: repo.path, name: repo.name, hasWindow: false, isWorking: false, cards: repo.scrum?.cards ?? [] };
    return undefined;
  };

  ipcMain.handle(IPC.focusSession, async (_event, id: SessionId) => deps.focusSession(id));

  ipcMain.handle(IPC.acknowledge, (_event, id: SessionId) => {
    deps.engine.acknowledge(id);
  });

  ipcMain.handle(IPC.acknowledgeAll, () => {
    deps.engine.acknowledgeAll();
  });

  ipcMain.handle(IPC.getProjects, () => deps.projects.getProjects());

  ipcMain.handle(IPC.getRepository, (): RepoState => deps.repository.getState());

  ipcMain.handle(IPC.refreshRepository, (): Promise<RepoState> => deps.repository.refresh());

  // A fresh read of the folder main knows under this key; the renderer never names the folder.
  ipcMain.handle(IPC.getProjectDetail, async (_event, key: unknown): Promise<ProjectDetail | null> => {
    const project = projectOf(key);
    return project ? deps.repository.describe(project.path) : null;
  });

  ipcMain.handle(IPC.focusProject, async (_event, key: unknown) => {
    const project = projectOf(key);
    return project ? deps.focusProject(project.key) : noProjectResult();
  });

  // The window when there is one, else VS Code started on the folder.
  ipcMain.handle(IPC.openInVsCode, async (_event, key: unknown): Promise<ProjectActionResult> => {
    const project = projectOf(key);
    if (!project) return { ok: false, message: 'That project is no longer shown.' };
    if (project.hasWindow) {
      const focus = await deps.focusProject(project.key);
      if (focus.ok) return { ok: true, message: focus.message };
    }
    return launchVsCode(project.path);
  });

  ipcMain.handle(IPC.openProjectFolder, async (_event, key: unknown): Promise<ProjectActionResult> => {
    const project = projectOf(key);
    if (!project) return { ok: false, message: 'That project is no longer shown.' };
    const failure = await shell.openPath(project.path);
    return failure === '' ? { ok: true, message: `Opened ${project.path}` } : { ok: false, message: failure };
  });

  // --- Stories and their prototypes (CONCEPT §6, §12). A story is named by its project's key
  // and its id; the file is found by the parser in the folder main knows. ---

  const noProject: ProjectActionResult = { ok: false, message: 'That project is no longer shown.' };

  ipcMain.handle(IPC.getStory, async (_event, key: unknown, storyId: unknown): Promise<StoryPageView | null> => {
    const project = projectOf(key);
    if (!project || typeof storyId !== 'string') return null;
    const read = await deps.repository.story(project.path, storyId);
    if (read === null) return null;
    // A page's address is made here, from the prototypes folder the profile names.
    const under = (pagePath: string): string => relative(resolve(read.prototypesDir), resolve(project.path, pagePath));
    return storyView({
      detail: read.detail,
      docs: read.docs,
      urlOf: (pagePath) => deps.prototypes.urlOf(read.prototypesDir, under(pagePath)),
    });
  });

  ipcMain.handle(IPC.getDoneStories, async (_event, key: unknown): Promise<DoneStoryView[]> => {
    const project = projectOf(key);
    return project ? deps.repository.doneStories(project.path) : [];
  });

  ipcMain.handle(IPC.openStoryFile, async (_event, key: unknown, storyId: unknown): Promise<ProjectActionResult> => {
    const project = projectOf(key);
    if (!project) return noProject;
    const read = typeof storyId === 'string' ? await deps.repository.story(project.path, storyId) : null;
    const target = read === null || read.detail.path === null ? null : insideProject(project.path, read.detail.path);
    if (read === null || target === null) return { ok: false, message: 'That story has no file any more.' };
    const failure = await shell.openPath(target);
    return failure === '' ? { ok: true, message: `Opened ${read.detail.path}` } : { ok: false, message: failure };
  });

  // The system's browser, for a look outside the window: named by story, prototype and page
  // number, so only something the story is linked to is opened.
  ipcMain.handle(
    IPC.openPrototype,
    async (_event, key: unknown, storyId: unknown, prototypeId: unknown, pageIndex: unknown): Promise<ProjectActionResult> => {
      const project = projectOf(key);
      if (!project) return noProject;
      const read = typeof storyId === 'string' ? await deps.repository.story(project.path, storyId) : null;
      const proto = read?.detail.prototypes.find((candidate) => candidate.id === prototypeId);
      if (proto === undefined) return { ok: false, message: 'That prototype is no longer linked to the story.' };
      const page = typeof pageIndex === 'number' ? proto.pages[pageIndex] : undefined;
      const shown = page?.path ?? proto.entry ?? proto.doc ?? proto.path;
      const target = insideProject(project.path, shown);
      if (target === null) return { ok: false, message: 'That prototype is not inside the project.' };
      const failure = await shell.openPath(target);
      return failure === '' ? { ok: true, message: `Opened ${shown}` } : { ok: false, message: failure };
    },
  );

  // --- Storage and cleanup (CONCEPT §14). The renderer names kinds and an age; what goes is
  // read again here, right before it goes. ---

  ipcMain.handle(IPC.getCleanupPlan, async (_event, key: unknown): Promise<CleanupPlan | null> => {
    const project = projectOf(key);
    if (!project) return null;
    const read = await deps.repository.cleanupRead(project.path);
    return read === null ? null : cleanupPlan(read, { projectPath: project.path, isWorking: project.isWorking, now: Date.now() });
  });

  ipcMain.handle(IPC.cleanUpProject, async (_event, key: unknown, raw: unknown): Promise<CleanupResult> => {
    const project = projectOf(key);
    const request = toCleanupRequest(raw);
    if (!project) return { ok: false, message: noProject.message, removed: 0, bytes: 0 };
    if (request === null) return { ok: false, message: 'Nothing was chosen to clean up.', removed: 0, bytes: 0 };
    const read = await deps.repository.cleanupRead(project.path);
    if (read === null) return { ok: false, message: 'The project could not be read.', removed: 0, bytes: 0 };
    const result = await removeHistory(read, request, { projectPath: project.path, isWorking: project.isWorking, now: Date.now() });
    await deps.repository.measure(project.path);
    await rereadProject(project.path);
    return result;
  });

  // A star belongs to a project main knows; one on a project that is gone can still be taken off.
  ipcMain.handle(IPC.getFavourites, (): string[] => deps.favourites.get());

  ipcMain.handle(IPC.setFavourite, (_event, key: unknown, isFavourite: unknown): string[] => {
    const project = projectOf(key);
    const starred = project?.key ?? (isFavourite !== true && typeof key === 'string' ? key : null);
    if (starred === null) return deps.favourites.get();
    const keys = deps.favourites.set(starred, isFavourite === true);
    broadcast(IPC.favouritesChanged, keys);
    return keys;
  });

  // --- Bridge to the court (CONCEPT §15): settings and ticks of the app's own; no key ever goes to the renderer. ---

  const bridgeView = (): BridgeView => bridgeViewOf(deps.bridge, deps.repository);

  ipcMain.handle(IPC.getBridge, (): BridgeView => bridgeView());

  ipcMain.handle(IPC.changeBridge, (_event, raw: unknown): BridgeResult => {
    const input = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    const change: BridgeChange = {};
    if (typeof input.address === 'string') change.address = input.address;
    if (typeof input.enabled === 'boolean') change.enabled = input.enabled;
    if (typeof input.key === 'string' || input.key === null) change.key = input.key;
    const outcome = deps.bridge.change(change);
    return { ok: outcome.ok, message: outcome.ok ? null : outcome.message, view: bridgeView() };
  });

  // A tick belongs to a project the repository found; a mark on one that is gone is refused.
  ipcMain.handle(IPC.markBridgeProject, (_event, key: unknown, raw: unknown): BridgeView => {
    const known = deps.repository.getState().projects.find((project) => project.key === key && project.hasScrum);
    const input = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    if (known !== undefined) {
      const mark: BridgeMark = {};
      if (typeof input.ticked === 'boolean') mark.ticked = input.ticked;
      if (typeof input.sensitive === 'boolean') mark.sensitive = input.sensitive;
      deps.bridge.mark(known.key, mark);
    }
    return bridgeView();
  });

  // The owner asks for the ideas now: a report first (the court names ideas by it), then the ideas.
  ipcMain.handle(IPC.fetchBridgeIdeas, async (): Promise<BridgeView> => {
    await deps.bridgeReporter.fetchNow();
    return bridgeView();
  });

  // --- Activity: read from the session logs by `core/activity`, nothing here names a file. ---

  ipcMain.handle(IPC.getActivity, (): ActivityReport => deps.activity.getReport());

  ipcMain.handle(IPC.refreshActivity, async (): Promise<void> => {
    await deps.activity.refresh({ maxAgeMs: ACTIVITY_FRESH_MS });
  });

  // A native folder dialog: the one place a path comes from the user, and it goes back to the
  // renderer, never the other way.
  ipcMain.handle(IPC.pickFolder, async (): Promise<string | null> => {
    const options = { title: 'Choose a folder with projects', properties: ['openDirectory' as const] };
    const parent = deps.windows.getMain();
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    return result.canceled || result.filePaths.length === 0 ? null : (result.filePaths[0] ?? null);
  });

  // --- Cards (CONCEPT §11). A card is found in our own project lists by project key and card
  // id; the renderer never supplies a path. ---

  const cardOf = (key: unknown, id: unknown): { target: CardTarget; card: ScrumCard; projectKey: string; hasWindow: boolean } | null => {
    const project = projectOf(key);
    const card = project?.cards.find((candidate) => candidate.id === id);
    if (project === undefined || card === undefined) return null;
    return {
      target: { projectPath: project.path, cardPath: card.path, cardId: card.id },
      card,
      projectKey: project.key,
      hasWindow: project.hasWindow,
    };
  };
  const noCard: CardActionResult = { ok: false, message: 'That card is no longer shown.' };

  ipcMain.handle(IPC.answerCard, async (_event, key: unknown, id: unknown, raw: unknown): Promise<CardActionResult> => {
    const found = cardOf(key, id);
    const reply = toReply(raw);
    if (found === null) return noCard;
    if (reply === null) return { ok: false, message: 'Nothing to write: the answer is empty or too long.' };
    const result = await answerCard(found.target, reply);
    await rereadProject(found.target.projectPath);
    return result;
  });

  ipcMain.handle(IPC.reopenCard, async (_event, key: unknown, id: unknown): Promise<CardActionResult> => {
    const found = cardOf(key, id);
    if (found === null) return noCard;
    const result = await reopenCard(found.target);
    await rereadProject(found.target.projectPath);
    return result;
  });

  // The app cannot type into a session: it brings the window forward (or starts VS Code on the
  // project) and leaves the line that names the card in the clipboard, to paste into the session.
  ipcMain.handle(IPC.discussCard, async (_event, key: unknown, id: unknown): Promise<CardActionResult> => {
    const found = cardOf(key, id);
    if (found === null) return noCard;
    const line = `Let us discuss card ${found.card.id} (${found.card.path}): ${found.card.title}`;
    clipboard.writeText(line);
    if (found.hasWindow) {
      const focus = await deps.focusProject(found.projectKey);
      return {
        ok: focus.ok,
        message: focus.ok
          ? `Window brought forward. Paste into its session: ${line}`
          : `${focus.message} The line is in the clipboard: ${line}`,
      };
    }
    const started = await launchVsCode(found.target.projectPath);
    return {
      ok: started.ok,
      message: started.ok
        ? `VS Code was started on the project. Paste into its session: ${line}`
        : `${started.message} The line is in the clipboard: ${line}`,
    };
  });

  ipcMain.handle(IPC.getInboxLater, (): InboxLater => deps.inbox.get(Date.now()));

  ipcMain.handle(IPC.setCardLater, (_event, key: unknown, id: unknown, isLater: unknown): InboxLater => {
    const found = cardOf(key, id);
    if (found === null) return deps.inbox.get(Date.now());
    const later = deps.inbox.set(inboxKey(found.projectKey, found.card.id), isLater === true, Date.now());
    broadcast(IPC.inboxLaterChanged, later);
    deps.onInboxChanged?.();
    return later;
  });

  // Evidence is named by its place in the card's own list, so only a file the card names is read.
  const evidenceOf = (key: unknown, id: unknown, index: unknown): { root: string; path: string } | null => {
    const found = cardOf(key, id);
    const path = typeof index === 'number' ? found?.card.evidence[index] : undefined;
    return found === null || path === undefined ? null : { root: found.target.projectPath, path };
  };

  ipcMain.handle(IPC.getCardEvidence, async (_event, key: unknown, id: unknown, index: unknown): Promise<string | null> => {
    const evidence = evidenceOf(key, id, index);
    return evidence === null ? null : readEvidenceImage(evidence.root, evidence.path);
  });

  ipcMain.handle(IPC.openCardEvidence, async (_event, key: unknown, id: unknown, index: unknown): Promise<CardActionResult> => {
    const evidence = evidenceOf(key, id, index);
    const file = evidence === null ? null : evidenceFile(evidence.root, evidence.path);
    if (evidence === null || file === null) return { ok: false, message: 'That file is not inside the project.' };
    const failure = await shell.openPath(file);
    return failure === '' ? { ok: true, message: `Opened ${evidence.path}` } : { ok: false, message: `${evidence.path}: ${failure}` };
  });

  ipcMain.handle(IPC.getHostRoots, (): HostRootInfo[] =>
    deps.hostRoots().map((root) => ({ id: root.id, kind: root.kind, distro: root.distro, claudeDir: root.claudeDir })),
  );

  ipcMain.handle(IPC.getSettings, () => deps.settings.get());

  ipcMain.handle(IPC.setSettings, (_event, partial: unknown) => deps.settings.set(partial));

  ipcMain.handle(IPC.resetSettings, () => deps.settings.reset());

  ipcMain.handle(IPC.getShortcutStatus, () => deps.shortcutManager.status());

  ipcMain.handle(IPC.refresh, async () => {
    await Promise.all([deps.engine.refreshNow(), deps.projects.refreshScrum(), deps.repository.refresh()]);
  });

  ipcMain.handle(IPC.copyText, (_event, text: string) => {
    if (typeof text === 'string') clipboard.writeText(text);
  });

  ipcMain.handle(IPC.diagnostics, (): DiagnosticsInfo => ({
    claudeDir: deps.claudeDir,
    adapterId: deps.adapterId,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron ?? 'unknown',
    focusBackend: deps.focuser.backendName(),
    platform: `${process.platform} ${process.arch}`,
    protocolTarget: deps.protocolRegistration,
    modelWindows: deps.windowSource?.status() ?? null,
    updates: deps.updater?.status() ?? null,
  }));

  ipcMain.handle(IPC.quit, () => {
    deps.quit();
  });

  // The Settings checkbox (D7) awaits this — a forced refresh happens inside the call, so the
  // toggle's own success/failure is visible immediately rather than on the next background tick.
  ipcMain.handle(IPC.refreshModelWindows, async () => {
    if (!deps.windowSource) return null;
    return deps.windowSource.refresh({ force: true });
  });

  // Mirrors the model-windows handler above: a forced check happens inside the call, so the
  // Settings "Check now" button shows its own outcome immediately.
  ipcMain.handle(IPC.refreshUpdateCheck, async () => {
    if (!deps.updater) return null;
    return deps.updater.refresh({ force: true });
  });

  // "Install and restart" in Settings. Main decides: nothing installs unless a download is ready.
  ipcMain.handle(IPC.installUpdate, () => deps.updater?.installAndRestart() ?? false);

  ipcMain.handle(IPC.windowMinimize, () => {
    deps.windows.minimize();
  });

  ipcMain.handle(IPC.windowToggleMaximize, () => {
    deps.windows.toggleMaximize();
  });

  ipcMain.handle(IPC.windowClose, () => {
    deps.windows.close();
  });

  ipcMain.handle(IPC.getWindowState, (): WindowState => deps.windows.state());
}

function noProjectResult(): FocusResult {
  return { ok: false, method: 'none', flashed: false, target: null, message: 'That project is no longer shown.', cwd: '' };
}

export function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}
