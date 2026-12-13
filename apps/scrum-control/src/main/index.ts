/**
 * Electron main (§3). A single process tree — no separate service to install or supervise.
 *
 * Startup order matters for N5: settings → engine (live tier only) → projects → window, so the
 * window opens with data rather than empty. The repository scan starts afterwards, in the
 * background, and never delays the window.
 *
 * **Single-instance lock** (§12 "Open decisions"): recommended for M2 and included here.
 * Two instances would both be read-only and harmless, but would double every toast — and
 * doubling notifications defeats the purpose of the app.
 */

import { app, globalShortcut, safeStorage, session } from 'electron';
import { join } from 'node:path';
import { ActivityService } from '../core/activity/service.ts';
import { REFRESH_CADENCE_MS } from '../core/context/windowSource.ts';
import { createEngine } from '../core/createEngine.ts';
import type { SessionId } from '../core/model/types.ts';
import { needsYouCount } from '../core/projects/attention.ts';
import { ProjectsService } from '../core/projects/service.ts';
import { PrototypeServer } from '../core/prototypes/server.ts';
import { createVsCodeFolderReader } from '../core/projects/vscodeFolders.ts';
import { RepositoryService } from '../core/repository/service.ts';
import { IPC, type FocusResult, type ProtocolRegistration } from '../shared/ipc.ts';
import { loadActivityCache, saveActivityCache } from './activityStore.ts';
import { applyAutostart, healAutostartPath, startedAtLogin } from './autostart.ts';
import { BridgeReporter } from './bridge.ts';
import { BridgeStore, type KeyProtection } from './bridgeStore.ts';
import { answerFromCourt } from './cards.ts';
import { setIntakeColumn, writeIntakeIdea, writeOrder } from './intake.ts';
import { FavouritesStore } from './favouritesStore.ts';
import { WindowFocuser, type Focuser } from './focus/focuser.ts';
import { MacFocuser } from './focus/mac.ts';
import { createWindowLister } from './focus/windowList.ts';
import { createWindowProbe } from './focus/windowProbe.ts';
import { InboxStore, inboxKey } from './inboxStore.ts';
import { bridgeViewOf, broadcast, registerIpc } from './ipc.ts';
import { runAppUserModelId } from './icon-assets.ts';
import { Notifier } from './notifier.ts';
import { overlayImage } from './overlay.ts';
import { declarePrototypeScheme, servePrototypes } from './prototypes.ts';
import { SettingsStore } from './settings.ts';
import { ShortcutManager } from './shortcuts.ts';
import { surfaceToShow } from './surface.ts';
import {
  buildProtocolRegistration,
  protocolClientTarget,
  TOAST_PROTOCOL,
  toastActionFromArgv,
  type ToastAction,
} from './toast-protocol.ts';
import { announceUpdatedVersion, createUpdater, reportFailedMacInstall } from './updater.ts';
import { WindowManager } from './windows.ts';

export { surfaceToShow };

/**
 * `SCRUM_CONTROL_DATA_DIR` gives a run its own profile (for checks): settings, window bounds and
 * caches live there, the `scrum-control://` protocol is not registered and the login item is not
 * touched, so such a run cannot disturb the installed app.
 */
const dataDirOverride = process.env.SCRUM_CONTROL_DATA_DIR?.trim() || null;

/**
 * The data directory is pinned to `%APPDATA%\scrum-control` for packaged and dev runs alike,
 * and before anything reads `userData` (the single-instance lock, the settings): Electron would otherwise derive it from the product name ("Scrum Control") when
 * packaged and from the package name in dev. One stable name keeps the app clear of
 * claude-control's `%APPDATA%\claude-control` and lets the CLI find the same files.
 */
app.setPath('userData', dataDirOverride ?? join(app.getPath('appData'), 'scrum-control'));

/**
 * How often the background tick asks the update service to reconsider. The real cadence (one
 * check a day, a half-hour backoff after a failure) lives inside `UpdateService`; this only has
 * to be fine enough that a machine left running gets there without a restart.
 */
const UPDATE_CHECK_TICK_MS = 60 * 60 * 1000;

/** A snoozed card comes back at midnight; the taskbar count has to notice without any other event. */
const ATTENTION_TICK_MS = 60 * 1000;

/** A finished turn is worth a look at the session logs, but not more often than this. */
const ACTIVITY_AFTER_TURN_MS = 60 * 1000;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  // The lock belongs to the data folder, which a dev run shares with the installed app. Without
  // these lines `npm run dev` would end without a word while the installed app is running.
  process.stderr.write(
    `[scrum-control] Scrum Control is already running on ${app.getPath('userData')}; it was asked to come forward.\n` +
      '[scrum-control] Quit it first, or set SCRUM_CONTROL_DATA_DIR to give this run a profile of its own.\n',
  );
  app.quit();
} else {
  void bootstrap();
}

async function bootstrap(): Promise<void> {
  // Required on Windows for toasts to be attributed to this app (F5). A dev run has an ID of
  // its own, so it never claims the installed app's one.
  app.setAppUserModelId(runAppUserModelId());
  // Toast buttons exist on Windows only, so no other platform registers the scheme.
  const protocolRegistration: ProtocolRegistration =
    dataDirOverride || process.platform !== 'win32' ? { state: 'unsupported' } : registerToastProtocol();
  // The self-update check, the opt-in exact-context-window lookup and the opt-in bridge to the
  // owner's kingdom are the only requests the app makes, so there is nothing here for Electron's
  // HTTP cache to usefully retain.
  app.commandLine.appendSwitch('disable-http-cache');
  // The scheme the window loads prototype pages from has to be declared before the app is ready.
  declarePrototypeScheme();

  await app.whenReady();

  // Prototype pages are read from the project folders by main and nowhere else (CONCEPT §13).
  const prototypes = new PrototypeServer();
  servePrototypes(session.defaultSession, prototypes);

  const settings = new SettingsStore(app.getPath('userData'));

  // The updater exists only where an update can actually be applied — a packaged Windows
  // or macOS install. A dev run constructs nothing at all, so there is no object that could check or
  // download anything. `enabled` follows the setting (on by default); nothing is requested while
  // it is off. A download that completes while the app runs is offered once ("Install and
  // restart"); otherwise it installs quietly on the next quit.
  const updater = createUpdater({
    enabled: settings.get().updates.enabled,
    onChange: (status) => broadcast(IPC.updateStatusChanged, status),
    dataDir: app.getPath('userData'),
  });

  // Heal first (a login item from an earlier install may point at an old EXE path), then
  // apply — so the setting always wins over whatever is currently registered.
  if (!dataDirOverride) {
    healAutostartPath();
    applyAutostart(settings.get().ui.autostart);
  }

  // Sync cache read for `hasTerminalWindow` — the real probe is async and runs out-of-band,
  // driven off the same `sessions` event the renderer already consumes (see below), so no
  // separate timer is needed.
  const windowProbe = createWindowProbe();

  const { engine, adapter, paths, windowSource, hostRoots } = createEngine({
    settings: settings.get(),
    hasTerminalWindow: (pid) => windowProbe.get(pid),
    // Electron's per-user data dir — the same root `SettingsStore` already writes under, so
    // the cache file (`model-windows.json`) lives next to `settings.json` rather than
    // introducing a second location.
    dataDir: app.getPath('userData'),
  });

  const windows = new WindowManager({
    rendererDir: join(app.getAppPath(), 'out', 'renderer'),
    devServerUrl: process.env.ELECTRON_RENDERER_URL ?? null,
    preload: join(app.getAppPath(), 'out', 'preload', 'index.cjs'),
    userDataDir: app.getPath('userData'),
  });

  // VS Code's own list of the folders it has open: the projects service reads it, and on macOS
  // it is what tells a jump which window to ask for.
  const vscodeFolders = createVsCodeFolderReader(app.getPath('appData'));

  // macOS enumerates no windows (that needs a permission the app does not ask for): it finds the
  // app that hosts a session and brings it forward. Windows picks the window itself.
  const focuser: Focuser =
    process.platform === 'darwin'
      ? new MacFocuser({ ideWindows: () => engine.getIdeWindows(), openFolders: () => vscodeFolders().opened })
      : new WindowFocuser({ ideWindows: () => engine.getIdeWindows() });

  // Open VS Code windows, scrum state and the projects built from them (CONCEPT sections 3, 4).
  // The window list is read on every engine tick, so it is cached and can never throw. The
  // repository's projects count as known folders, so the engine's history paths cover them too.
  const projects = new ProjectsService({
    engine,
    settings: () => settings.get(),
    configDir: paths.root,
    listWindows: createWindowLister(),
    // VS Code's own folder list, so a window with no Claude lock and no session is found too.
    // `%APPDATA%` on Windows, `~/Library/Application Support` on macOS.
    vscodeFolders,
    extraKnownPaths: () => repository.getState().projects.map((p) => p.path),
  });

  // The projects of the development folders (settings `repositories.roots`). Started after the
  // window is up: a scan of many folders must never delay it.
  const repository = new RepositoryService({
    roots: () => settings.get().repositories.roots,
    knownPaths: () => projects.getProjects().map((p) => p.path),
    configDir: paths.root,
  });

  const inbox = new InboxStore(app.getPath('userData'));
  const favourites = new FavouritesStore(app.getPath('userData'));

  // The bridge to the court (CONCEPT §15): off until the owner switches it on, with a key sealed by
  // the operating system's protected storage. The reporter is the only module that talks to it.
  const keyProtection: KeyProtection = {
    // On Linux the `basic_text` backend uses a fixed password: that is no protection.
    available: () =>
      safeStorage.isEncryptionAvailable() &&
      !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text'),
    encrypt: (text) => safeStorage.encryptString(text).toString('base64'),
    decrypt: (sealed) => {
      try {
        return safeStorage.decryptString(Buffer.from(sealed, 'base64'));
      } catch {
        return null;
      }
    },
  };
  const bridge = new BridgeStore(app.getPath('userData'), keyProtection);
  const bridgeReporter = new BridgeReporter({
    store: bridge,
    sources: () => repository.getSnapshots()?.map((read) => ({ pathKey: read.key, name: read.name, sensitive: false, snapshot: read.snapshot })) ?? null,
    // The released ideas of the ticked projects are written as intake files, by `intake.ts` alone.
    intake: {
      write: writeIntakeIdea,
      writeOrder,
      setColumn: setIntakeColumn,
      answer: answerFromCourt,
      locate: (pathKey) => repository.getProject(pathKey)?.path ?? null,
      written: (projectPath) => void repository.refreshProject(projectPath),
    },
  });
  repository.onScanned(() => bridgeReporter.changed());
  bridge.onChange(() => broadcast(IPC.bridgeChanged, bridgeViewOf(bridge, repository)));
  bridgeReporter.start();

  // What the session logs say about the owner's work: the Statistics view and "last worked on"
  // in the Projects view. Started after the repository's first scan, in the background; its cache
  // in the data dir means only the first run ever reads every log.
  const activity = new ActivityService({
    roots: hostRoots,
    knownProjects: () => [...repository.getState().projects, ...projects.getProjects()],
    load: () => loadActivityCache(app.getPath('userData')),
    save: (cache) => saveActivityCache(app.getPath('userData'), cache),
  });
  activity.on('activity', () => broadcast(IPC.activityChanged, activity.getReport()));

  const notifier = new Notifier({
    settings: () => settings.get().notifications,
    onActivate: (sessionId) => {
      void focusSession(sessionId);
    },
    isMuted: (sessionId) => engine.isMuted(sessionId),
    onActivateProject: (projectKey) => {
      void focusProject(projectKey);
    },
  });

  /**
   * What needs the owner, on the taskbar button: an overlay with the count, and a flash when it
   * rose while the window is not focused. Nothing flashes until the repository's first scan has
   * ended: what was already waiting at start is the baseline, not news.
   */
  let lastNeedsYou: number | null = null;
  let baselineDone = false;
  function updateAttention(): void {
    const now = Date.now();
    const later = inbox.get(now);
    const count = needsYouCount({
      active: projects.getProjects(),
      repo: repository.getState().projects,
      isSnoozed: (projectKey, cardId) => (later[inboxKey(projectKey, cardId)] ?? 0) > now,
    });
    const settled = baselineDone;
    baselineDone = repository.getState().scannedAt !== null;
    if (count === lastNeedsYou) return;
    const rose = settled && lastNeedsYou !== null && count > lastNeedsYou;
    lastNeedsYou = count;
    const overlay = overlayImage(count);
    windows.setOverlay(overlay?.image ?? null, overlay ? `${count} need${count === 1 ? 's' : ''} you` : '', overlay?.label ?? '');
    if (rose) windows.flash();
  }

  engine.on('sessions', () => {
    // Piggybacks on the engine's own refresh cadence (tick + file-change driven) instead of a
    // separate timer. `getLiveSessions()` is the unfiltered list on purpose — see its doc.
    void windowProbe.refresh(engine.getLiveSessions());
  });
  engine.on('transitions', (transitions) => {
    notifier.handle(transitions);
    // A turn or a session that just ended changed what was worked on last.
    if (transitions.some((transition) => !transition.seeded && (transition.to === 'done' || transition.to === 'ended'))) {
      void activity.refresh({ maxAgeMs: ACTIVITY_AFTER_TURN_MS });
    }
  });
  projects.on('projects', (list) => {
    broadcast(IPC.projectsChanged, list);
    updateAttention();
  });
  repository.on('repository', (state) => {
    broadcast(IPC.repositoryChanged, state);
    updateAttention();
    // Which project a session folder belongs to follows the projects found.
    activity.projectsChanged();
  });
  projects.on('scrumNotifications', (notifications) => notifier.handleScrum(notifications));
  engine.on('error', (error) => {
    process.stderr.write(`[scrum-control] ${error.message}\n`);
  });

  const shortcutManager = new ShortcutManager({
    onToggle: () => windows.toggleFromShortcut(),
  });

  let rootsKey = JSON.stringify(settings.get().repositories.roots);
  settings.onChange((next) => {
    void engine.updateSettings(next);
    void projects.refreshSettings();
    updater?.setEnabled(next.updates.enabled);
    if (!dataDirOverride) applyAutostart(next.ui.autostart);
    shortcutManager.apply(next.ui.globalShortcut);
    const nextRoots = JSON.stringify(next.repositories.roots);
    if (nextRoots !== rootsKey) {
      rootsKey = nextRoots;
      void repository.refresh();
    }
    broadcast(IPC.shortcutStatusChanged, shortcutManager.status());
    broadcast(IPC.settingsChanged, next);
  });

  registerIpc({
    engine,
    settings,
    focuser,
    windows,
    shortcutManager,
    claudeDir: paths.root,
    adapterId: adapter.id,
    focusSession,
    quit,
    protocolRegistration,
    windowSource,
    updater,
    projects,
    repository,
    hostRoots,
    focusProject,
    inbox,
    onInboxChanged: updateAttention,
    activity,
    favourites,
    bridge,
    bridgeReporter,
    prototypes,
  });

  // Opt-in exact-context-window refresh (story 005, D6). `refresh()` is a no-op while the
  // setting is off (checked inside `WindowSource`, not here) and never throws, so firing it
  // without awaiting cannot block or crash startup (AC2). The interval mirrors the class's own
  // cadence — ticking more often would be wasted work, since `refresh()` itself will no-op
  // until the due-check window has passed.
  if (windowSource) {
    void windowSource.refresh();
    const windowRefreshTimer = setInterval(() => {
      void windowSource.refresh();
    }, REFRESH_CADENCE_MS);
    windowRefreshTimer.unref?.();
    app.on('before-quit', () => clearInterval(windowRefreshTimer));
  }

  // The same shape for the update check. `updater` is null unless this is a packaged Windows
  // install, so a dev run arms no timer and makes no request at all; `refresh()` is a no-op
  // while `updates.enabled` is off, keeps to its own cadence and never throws — so firing it
  // unawaited cannot delay or break startup.
  if (updater) {
    void updater.refresh();
    const updateCheckTimer = setInterval(() => {
      void updater.refresh();
    }, UPDATE_CHECK_TICK_MS);
    updateCheckTimer.unref?.();
    app.on('before-quit', () => clearInterval(updateCheckTimer));
  }

  const attentionTimer = setInterval(updateAttention, ATTENTION_TICK_MS);
  attentionTimer.unref?.();
  app.on('before-quit', () => clearInterval(attentionTimer));

  // "Updated to vX.Y.Z", once, on the first start of a newer version than the one before.
  announceUpdatedVersion(app.getPath('userData'));

  // Live tier first (N5), then the open windows; the window opens on what they found.
  await engine.start();
  // After the engine: the first pass over the open windows is the baseline for scrum toasts.
  await projects.start();

  shortcutManager.apply(settings.get().ui.globalShortcut);
  broadcast(IPC.shortcutStatusChanged, shortcutManager.status());

  // Started by the login item: the window waits in the taskbar instead of taking the screen.
  const startedByAutostart = startedAtLogin(process.argv);

  // `--show [inbox|active|projects|settings]` picks the view. Useful when starting the app from
  // a terminal to check a change; without it the window opens on the view used last.
  const show = surfaceToShow(process.argv, process.env.CC_SHOW_WINDOW ?? null);
  const mainWindow = windows.openMain(show ? { tab: show } : undefined, { minimized: startedByAutostart });
  // The window is the app: closing it ends the process.
  mainWindow.on('closed', () => quit());
  updateAttention();
  void repository.start().then(() => activity.start());
  // macOS: an update that could not replace the app is reported now, with the window up.
  void reportFailedMacInstall(app.getPath('userData'));

  // A toast button (D6) reaches us as a *new* process launched by the shell for the
  // `scrum-control://` URI; the lock above bounces it here with its argv. Anything else is a
  // user starting the app a second time, which means "show me the app".
  app.on('second-instance', (_event, argv) => {
    const action = toastActionFromArgv(argv);
    if (action) runToastAction(action);
    else windows.openMain();
  });

  // Same URI, but the app was not running when the button was pressed: then there is no second
  // instance and the URI is simply in our own command line. Runs last, so the engine is
  // started and `jump` can find its session.
  const startupAction = toastActionFromArgv(process.argv);
  if (startupAction) runToastAction(startupAction);

  app.on('window-all-closed', () => quit());

  // macOS: a click on the dock icon while the window is minimized.
  app.on('activate', () => {
    windows.openMain();
  });

  app.on('before-quit', () => {
    void teardown();
  });

  // Belt-and-suspenders: guarantees the registration is gone even if `before-quit` is cancelled.
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  async function focusSession(sessionId: SessionId): Promise<FocusResult> {
    const session = engine.getSession(sessionId);
    if (!session) {
      return {
        ok: false,
        method: 'none',
        flashed: false,
        target: null,
        message: 'That session is no longer live.',
        cwd: '',
      };
    }
    // Jumping to a session is the strongest possible "I have seen this", so it clears the
    // badge for it whether the focus itself succeeds or not.
    engine.acknowledge(sessionId);
    return focuser.focus(session);
  }

  /**
   * What a toast button does (D6). "Jump" is the same path as clicking the toast body, and
   * "Mute" is the same call the renderer's mute switch makes over IPC — one behaviour each,
   * reached from a second entry point.
   */
  function runToastAction(action: ToastAction): void {
    if (action.action === 'project') {
      void focusProject(action.projectKey);
      return;
    }
    const sessionId = action.sessionId as SessionId;
    if (action.action === 'mute') engine.setMuted(sessionId, true);
    else void focusSession(sessionId);
  }

  /** Brings the project's VS Code window forward - the Open window button and a scrum toast's click. */
  async function focusProject(key: string): Promise<FocusResult> {
    const project = projects.getProject(key);
    if (!project) {
      return {
        ok: false,
        method: 'none',
        flashed: false,
        target: null,
        message: 'That project is no longer shown.',
        cwd: '',
      };
    }
    return focuser.focusProject(project);
  }

  /** Stops the services and drops the window; once, however many ways lead here. */
  let tornDown: Promise<void> | null = null;
  function teardown(): Promise<void> {
    if (!tornDown) {
      bridgeReporter.dispose();
      tornDown = Promise.all([engine.stop(), projects.dispose(), repository.dispose(), activity.dispose()])
        .then(() => undefined)
        .finally(() => {
          shortcutManager.dispose();
          windows.destroy();
        });
    }
    return tornDown;
  }

  function quit(): void {
    void teardown().finally(() => app.quit());
  }
}

/**
 * Makes `scrum-control://` ours, so the shell can hand a toast button's URI back to the app
 * (D6). Windows-only: that is the only platform where the buttons exist, and registering a
 * scheme elsewhere would be a side effect nothing asked for. A dev run has no exe of its own,
 * so the registration has to name Electron plus the script it should run.
 */
function registerToastProtocol(): ProtocolRegistration {
  const target = protocolClientTarget(process.execPath, app.isPackaged, process.argv[1]);
  let outcome: { ok: true } | { ok: false; error?: unknown };
  try {
    const ok = target.path
      ? app.setAsDefaultProtocolClient(TOAST_PROTOCOL, target.path, target.args ?? [])
      : app.setAsDefaultProtocolClient(TOAST_PROTOCOL);
    outcome = ok ? { ok: true } : { ok: false };
  } catch (error) {
    // A blocked registry write costs the buttons, not the app — the toast itself still shows.
    outcome = { ok: false, error };
  }
  return buildProtocolRegistration(process.platform, target, outcome, process.execPath);
}
