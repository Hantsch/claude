/**
 * Preload bridge. The renderer gets exactly the functions in `RendererApi` and nothing
 * else: no `require`, no `ipcRenderer`, no filesystem (§3).
 */

import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC,
  type ActivityReport,
  type AppSettings,
  type BridgeResult,
  type BridgeView,
  type CardActionResult,
  type CleanupPlan,
  type CleanupResult,
  type DoneStoryView,
  type HostRootInfo,
  type InboxLater,
  type ModelWindowStatus,
  type ProjectActionResult,
  type ProjectDetail,
  type ProjectView,
  type RendererApi,
  type RepoState,
  type ShortcutStatus,
  type StoryPageView,
  type UpdateStatus,
  type WindowState,
} from '../shared/ipc.ts';

/** `payload` is typed by the `RendererApi` signature that calls this. */
function subscribe(channel: string, listener: (payload: never) => void): () => void {
  const wrapped = (_event: Electron.IpcRendererEvent, ...args: unknown[]): void =>
    listener(args[0] as never);
  ipcRenderer.on(channel, wrapped);
  return () => ipcRenderer.off(channel, wrapped);
}

const api: RendererApi = {
  getProjects: () => ipcRenderer.invoke(IPC.getProjects) as Promise<ProjectView[]>,
  getRepository: () => ipcRenderer.invoke(IPC.getRepository) as Promise<RepoState>,
  refreshRepository: () => ipcRenderer.invoke(IPC.refreshRepository) as Promise<RepoState>,
  getProjectDetail: (key) => ipcRenderer.invoke(IPC.getProjectDetail, key) as Promise<ProjectDetail | null>,
  focusProject: (key) => ipcRenderer.invoke(IPC.focusProject, key),
  openInVsCode: (key) => ipcRenderer.invoke(IPC.openInVsCode, key) as Promise<ProjectActionResult>,
  openProjectFolder: (key) => ipcRenderer.invoke(IPC.openProjectFolder, key) as Promise<ProjectActionResult>,
  getStory: (key, storyId) => ipcRenderer.invoke(IPC.getStory, key, storyId) as Promise<StoryPageView | null>,
  getDoneStories: (key) => ipcRenderer.invoke(IPC.getDoneStories, key) as Promise<DoneStoryView[]>,
  openStoryFile: (key, storyId) => ipcRenderer.invoke(IPC.openStoryFile, key, storyId) as Promise<ProjectActionResult>,
  openPrototype: (key, storyId, prototypeId, pageIndex) =>
    ipcRenderer.invoke(IPC.openPrototype, key, storyId, prototypeId, pageIndex) as Promise<ProjectActionResult>,
  getCleanupPlan: (key) => ipcRenderer.invoke(IPC.getCleanupPlan, key) as Promise<CleanupPlan | null>,
  cleanUpProject: (key, request) => ipcRenderer.invoke(IPC.cleanUpProject, key, request) as Promise<CleanupResult>,
  getFavourites: () => ipcRenderer.invoke(IPC.getFavourites) as Promise<string[]>,
  setFavourite: (key, isFavourite) => ipcRenderer.invoke(IPC.setFavourite, key, isFavourite) as Promise<string[]>,
  getBridge: () => ipcRenderer.invoke(IPC.getBridge) as Promise<BridgeView>,
  changeBridge: (change) => ipcRenderer.invoke(IPC.changeBridge, change) as Promise<BridgeResult>,
  markBridgeProject: (key, mark) => ipcRenderer.invoke(IPC.markBridgeProject, key, mark) as Promise<BridgeView>,
  fetchBridgeIdeas: () => ipcRenderer.invoke(IPC.fetchBridgeIdeas) as Promise<BridgeView>,
  onBridgeChanged: (listener) => subscribe(IPC.bridgeChanged, listener as (payload: never) => void),
  getActivity: () => ipcRenderer.invoke(IPC.getActivity) as Promise<ActivityReport>,
  refreshActivity: () => ipcRenderer.invoke(IPC.refreshActivity) as Promise<void>,
  focusSession: (id) => ipcRenderer.invoke(IPC.focusSession, id),
  acknowledge: (id) => ipcRenderer.invoke(IPC.acknowledge, id) as Promise<void>,
  acknowledgeAll: () => ipcRenderer.invoke(IPC.acknowledgeAll) as Promise<void>,
  answerCard: (projectKey, cardId, reply) =>
    ipcRenderer.invoke(IPC.answerCard, projectKey, cardId, reply) as Promise<CardActionResult>,
  reopenCard: (projectKey, cardId) =>
    ipcRenderer.invoke(IPC.reopenCard, projectKey, cardId) as Promise<CardActionResult>,
  discussCard: (projectKey, cardId) =>
    ipcRenderer.invoke(IPC.discussCard, projectKey, cardId) as Promise<CardActionResult>,
  getInboxLater: () => ipcRenderer.invoke(IPC.getInboxLater) as Promise<InboxLater>,
  setCardLater: (projectKey, cardId, isLater) =>
    ipcRenderer.invoke(IPC.setCardLater, projectKey, cardId, isLater) as Promise<InboxLater>,
  getCardEvidence: (projectKey, cardId, index) =>
    ipcRenderer.invoke(IPC.getCardEvidence, projectKey, cardId, index) as Promise<string | null>,
  openCardEvidence: (projectKey, cardId, index) =>
    ipcRenderer.invoke(IPC.openCardEvidence, projectKey, cardId, index) as Promise<CardActionResult>,
  getSettings: () => ipcRenderer.invoke(IPC.getSettings) as Promise<AppSettings>,
  setSettings: (settings) => ipcRenderer.invoke(IPC.setSettings, settings),
  resetSettings: () => ipcRenderer.invoke(IPC.resetSettings),
  getShortcutStatus: () => ipcRenderer.invoke(IPC.getShortcutStatus) as Promise<ShortcutStatus>,
  pickFolder: () => ipcRenderer.invoke(IPC.pickFolder) as Promise<string | null>,
  diagnostics: () => ipcRenderer.invoke(IPC.diagnostics),
  getHostRoots: () => ipcRenderer.invoke(IPC.getHostRoots) as Promise<HostRootInfo[]>,
  refreshModelWindows: () =>
    ipcRenderer.invoke(IPC.refreshModelWindows) as Promise<ModelWindowStatus | null>,
  refreshUpdateCheck: () =>
    ipcRenderer.invoke(IPC.refreshUpdateCheck) as Promise<UpdateStatus | null>,
  installUpdate: () => ipcRenderer.invoke(IPC.installUpdate) as Promise<boolean>,
  refresh: () => ipcRenderer.invoke(IPC.refresh) as Promise<void>,
  copyText: (text) => ipcRenderer.invoke(IPC.copyText, text) as Promise<void>,
  quit: () => ipcRenderer.invoke(IPC.quit) as Promise<void>,
  windowMinimize: () => ipcRenderer.invoke(IPC.windowMinimize) as Promise<void>,
  windowToggleMaximize: () => ipcRenderer.invoke(IPC.windowToggleMaximize) as Promise<void>,
  windowClose: () => ipcRenderer.invoke(IPC.windowClose) as Promise<void>,
  getWindowState: () => ipcRenderer.invoke(IPC.getWindowState) as Promise<WindowState>,
  onProjectsChanged: (listener) => subscribe(IPC.projectsChanged, listener as (payload: never) => void),
  onRepositoryChanged: (listener) => subscribe(IPC.repositoryChanged, listener as (payload: never) => void),
  onInboxLaterChanged: (listener) => subscribe(IPC.inboxLaterChanged, listener as (payload: never) => void),
  onFavouritesChanged: (listener) => subscribe(IPC.favouritesChanged, listener as (payload: never) => void),
  onActivityChanged: (listener) => subscribe(IPC.activityChanged, listener as (payload: never) => void),
  onSettingsChanged: (listener) => subscribe(IPC.settingsChanged, listener as (payload: never) => void),
  onShortcutStatusChanged: (listener) =>
    subscribe(IPC.shortcutStatusChanged, listener as (payload: never) => void),
  onUpdateStatusChanged: (listener) =>
    subscribe(IPC.updateStatusChanged, listener as (payload: never) => void),
  onWindowStateChanged: (listener) => subscribe(IPC.windowStateChanged, listener as (payload: never) => void),
  onNavigate: (listener) => subscribe(IPC.navigate, listener as (payload: never) => void),
  onPrototypeRefused: (listener) => subscribe(IPC.prototypeRefused, listener as (payload: never) => void),
};

contextBridge.exposeInMainWorld('claudeControl', api);
