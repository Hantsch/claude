/**
 * IPC handlers (§3). The renderer asks; main answers with finished view models. Nothing
 * here accepts a path or a command from the renderer that would let it read arbitrary
 * files — `revealPath` is restricted to paths the renderer was given in the first place, and a
 * card is named by its project and its id, never by a path (CONCEPT §11).
 */

import { BrowserWindow, app, clipboard, ipcMain, shell } from 'electron';
import type { WindowSource } from '../core/context/windowSource.ts';
import type { UpdateService } from '../core/updates/updateService.ts';
import type { ControlEngine } from '../core/engine.ts';
import type { HostRoot } from '../core/hosts/roots.ts';
import type { ProjectsService } from '../core/projects/service.ts';
import type { HistoryQuery, SessionId } from '../core/model/types.ts';
import { answerCard, evidenceFile, readEvidenceImage, reopenCard, toReply, type CardTarget } from './cards.ts';
import { inboxKey, type InboxStore } from './inboxStore.ts';
import {
  IPC,
  type AppState,
  type CardActionResult,
  type DiagnosticsInfo,
  type FocusResult,
  type HostRootInfo,
  type InboxLater,
  type ProjectActionResult,
  type ScrumCard,
} from '../shared/ipc.ts';
import type { WindowFocuser } from './focus/focuser.ts';
import type { SettingsStore } from './settings.ts';
import type { ShortcutManager } from './shortcuts.ts';
import type { ProtocolRegistration } from './toast-protocol.ts';
import type { MainTab, WindowManager } from './windows.ts';

export interface IpcDeps {
  engine: ControlEngine;
  settings: SettingsStore;
  focuser: WindowFocuser;
  windows: WindowManager;
  shortcutManager: ShortcutManager;
  claudeDir: string;
  adapterId: string;
  state: () => AppState;
  focusSession: (id: SessionId) => Promise<FocusResult>;
  quit: () => void;
  protocolRegistration: ProtocolRegistration;
  /** Null when no data dir was supplied (story 005, D6) — no fetch is possible, only an estimate. */
  windowSource: WindowSource | null;
  /** Null unless this is a packaged Windows install — no update is possible otherwise. */
  updater: UpdateService | null;
  projects: ProjectsService;
  /** The Claude state roots in use right now, Windows first. */
  hostRoots: () => HostRoot[];
  focusProject: (key: string) => Promise<FocusResult>;
  /** The cards snoozed with "Later". */
  inbox: InboxStore;
}

export function registerIpc(deps: IpcDeps): void {
  ipcMain.handle(IPC.getState, () => deps.state());

  ipcMain.handle(IPC.getHistory, (_event, query: HistoryQuery) => deps.engine.listHistory(query ?? {}));

  ipcMain.handle(IPC.getDetail, async (_event, id: SessionId) => deps.engine.getDetail(id));

  ipcMain.handle(IPC.focusSession, async (_event, id: SessionId) => deps.focusSession(id));

  ipcMain.handle(IPC.acknowledge, (_event, id: SessionId) => {
    deps.engine.acknowledge(id);
  });

  ipcMain.handle(IPC.acknowledgeAll, () => {
    deps.engine.acknowledgeAll();
  });

  ipcMain.handle(IPC.dismiss, (_event, id: SessionId) => {
    deps.engine.dismiss(id);
  });

  ipcMain.handle(IPC.dismissAll, () => {
    deps.engine.dismissAll();
  });

  ipcMain.handle(IPC.setSessionMuted, (_event, id: SessionId, muted: boolean) => {
    deps.engine.setMuted(id, muted === true);
  });

  ipcMain.handle(IPC.getProjects, () => deps.projects.getProjects());

  ipcMain.handle(IPC.focusProject, async (_event, key: unknown) => {
    if (typeof key !== 'string') return noProjectResult();
    return deps.focusProject(key);
  });

  // The path comes from our own project list, never from the renderer: it only names the project.
  ipcMain.handle(IPC.openProjectFolder, async (_event, key: unknown): Promise<ProjectActionResult> => {
    const project = typeof key === 'string' ? deps.projects.getProject(key) : undefined;
    if (!project) return { ok: false, message: 'That project is no longer shown.' };
    const failure = await shell.openPath(project.path);
    return failure === '' ? { ok: true, message: `Opened ${project.path}` } : { ok: false, message: failure };
  });

  // --- Cards (CONCEPT §11). A card is found in our own project list by project key and card
  // id; the renderer never supplies a path. ---

  const cardOf = (key: unknown, id: unknown): { target: CardTarget; card: ScrumCard; projectKey: string } | null => {
    const project = typeof key === 'string' ? deps.projects.getProject(key) : undefined;
    const card = project?.scrum?.cards.find((candidate) => candidate.id === id);
    if (project === undefined || card === undefined) return null;
    return { target: { projectPath: project.path, cardPath: card.path, cardId: card.id }, card, projectKey: project.key };
  };
  const noCard: CardActionResult = { ok: false, message: 'That card is no longer shown.' };

  ipcMain.handle(IPC.answerCard, async (_event, key: unknown, id: unknown, raw: unknown): Promise<CardActionResult> => {
    const found = cardOf(key, id);
    const reply = toReply(raw);
    if (found === null) return noCard;
    if (reply === null) return { ok: false, message: 'Nothing to write: the answer is empty or too long.' };
    const result = await answerCard(found.target, reply);
    // Re-read at once, also after a refusal: the card on screen was stale then.
    await deps.projects.refreshProject(found.target.projectPath);
    return result;
  });

  ipcMain.handle(IPC.reopenCard, async (_event, key: unknown, id: unknown): Promise<CardActionResult> => {
    const found = cardOf(key, id);
    if (found === null) return noCard;
    const result = await reopenCard(found.target);
    await deps.projects.refreshProject(found.target.projectPath);
    return result;
  });

  // The app cannot type into a session: it brings the window forward and leaves the line that
  // names the card in the clipboard, to paste into the session.
  ipcMain.handle(IPC.discussCard, async (_event, key: unknown, id: unknown): Promise<CardActionResult> => {
    const found = cardOf(key, id);
    if (found === null) return noCard;
    const line = `Let us discuss card ${found.card.id} (${found.card.path}): ${found.card.title}`;
    clipboard.writeText(line);
    const focus = await deps.focusProject(found.projectKey);
    return {
      ok: focus.ok,
      message: focus.ok
        ? `Window brought forward. Paste into its session: ${line}`
        : `${focus.message} The line is in the clipboard: ${line}`,
    };
  });

  ipcMain.handle(IPC.getInboxLater, (): InboxLater => deps.inbox.get(Date.now()));

  ipcMain.handle(IPC.setCardLater, (_event, key: unknown, id: unknown, isLater: unknown): InboxLater => {
    const found = cardOf(key, id);
    if (found === null) return deps.inbox.get(Date.now());
    const later = deps.inbox.set(inboxKey(found.projectKey, found.card.id), isLater === true, Date.now());
    broadcast(IPC.inboxLaterChanged, later);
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
    await deps.engine.refreshNow();
  });

  ipcMain.handle(IPC.reindexHistory, () => {
    deps.engine.restartHistoryIndex();
  });

  ipcMain.handle(IPC.copyText, (_event, text: string) => {
    if (typeof text === 'string') clipboard.writeText(text);
  });

  ipcMain.handle(IPC.revealPath, async (_event, path: string) => {
    // Only paths that belong to a known session or history entry may be revealed.
    if (typeof path !== 'string' || !path) return;
    const known =
      deps.engine.listHistory({}).entries.some((entry) => entry.transcriptPath === path) ||
      deps.engine.getSnapshot().sessions.some((s) => s.transcriptPath === path || s.cwd === path);
    if (!known) return;
    shell.showItemInFolder(path);
  });

  ipcMain.handle(IPC.openMainWindow, (_event, tab: MainTab | undefined, sessionId?: SessionId) => {
    deps.windows.hidePopover();
    deps.windows.openMain(tab ?? 'projects', typeof sessionId === 'string' ? sessionId : null);
  });

  ipcMain.handle(IPC.openSessionDetail, (_event, id: SessionId) => {
    if (typeof id !== 'string') return;
    deps.windows.openDetail(id);
  });

  ipcMain.handle(IPC.closeDetailWindow, () => {
    deps.windows.closeDetail();
  });

  // The popover's own close button — explicit, so it closes even a pinned one.
  ipcMain.handle(IPC.closePopover, () => {
    deps.windows.hidePopover(true);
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

  // The popover sizes itself to its content, so it can ask for the height it needs (§8).
  ipcMain.handle('cc:popover-height', (_event, height: number) => {
    if (typeof height === 'number' && Number.isFinite(height)) deps.windows.resizePopover(height);
  });

  ipcMain.handle('cc:popover-pinned', () => deps.windows.isPopoverPinned());

  // Pinning is persisted, so a popover the user parked on their second screen is still
  // there after a restart — that is the point of pinning it in the first place.
  ipcMain.handle('cc:popover-pin', (_event, pinned: unknown) => {
    const next = deps.windows.setPopoverPinned(pinned === true);
    if (next !== deps.settings.get().ui.popoverPinned) {
      deps.settings.set({ ui: { ...deps.settings.get().ui, popoverPinned: next } });
    }
    return next;
  });
}

function noProjectResult(): FocusResult {
  return { ok: false, method: 'none', flashed: false, target: null, message: 'That project is no longer shown.', cwd: '' };
}

export function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}
