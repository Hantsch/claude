/**
 * The `electron-updater` side of the self-update (on by default, switched off in Settings) — the only file that imports it.
 *
 * Scrum Control is installed per user by an NSIS installer. A release carries that installer,
 * its `.blockmap` (for differential downloads) and `latest.yml` (version, file name, SHA-512).
 * `electron-updater`'s GitHub provider asks `github.com/Hantsch/claude/releases/latest` for the
 * newest release — plugin releases no longer create GitHub releases, so that is always Scrum
 * Control's — reads `latest.yml` from it, downloads the installer into its own cache
 * (`%LOCALAPPDATA%\scrum-control-updater`, apart from claude-control's) and verifies the SHA-512
 * before anything runs. The policy around it (when to check, the setting, when to ask) is
 * `core/updates/updateService.ts`'s `UpdateService`; this file only adapts the library to it.
 *
 * Installing: `quitAndInstall(true, true)` runs the installer silently and starts the new version
 * afterwards ("Install and restart"). Without that, `autoInstallOnAppQuit` installs it silently
 * on the next ordinary quit and the next start is the new version.
 *
 * macOS: a release also carries a zip of the app per processor (`...-arm64-mac.zip`,
 * `...-x64-mac.zip`) and `latest-mac.yml`. The library's `MacUpdater` finds the newest release
 * the same way, picks the zip for this processor and downloads it into its cache
 * (`~/Library/Caches/scrum-control-updater`) with the same SHA-512 check. What it cannot do is
 * install it: its install path is Squirrel.Mac, which only accepts an update signed with the
 * same Developer ID as the running app, and Scrum Control is signed ad hoc. So that step is
 * replaced (`replaceSquirrelStep`): the verified zip is handed to `macInstall.ts`, which unpacks
 * it, checks what came out, and swaps the bundle once the app has quit - with "Install and
 * restart" it starts the new version, on an ordinary quit it leaves the app closed. A swap that
 * fails puts the old app back and leaves a marker; the next start says so.
 *
 * Only a packaged Windows or macOS build gets an updater at all: a dev run has no installer to
 * replace and no `app-update.yml`, so it constructs nothing and can request nothing.
 */

import { app, dialog, Notification, shell } from 'electron';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileSha512, zipDigests } from '../core/updates/macInstall.ts';
import { installBlocker, stageUpdate, startSwap, type StagedUpdate } from './macInstall.ts';
import {
  UpdateService,
  type UpdateBackend,
  type UpdateCheckResult,
  type UpdateStatus,
} from '../core/updates/updateService.ts';

/** The slice of `electron-updater`'s `NsisUpdater` this file uses. */
interface NsisUpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowPrerelease: boolean;
  allowDowngrade: boolean;
  logger: unknown;
  checkForUpdates(): Promise<{ isUpdateAvailable?: boolean; updateInfo: { version: string } } | null>;
  downloadUpdate(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
  on(event: 'download-progress', listener: (info: { percent: number }) => void): unknown;
  removeListener(event: 'download-progress', listener: (info: { percent: number }) => void): unknown;
}

/**
 * Loaded on first use, so a run with updates off never even loads the library. `NsisUpdater` is
 * taken directly instead of the lazy `autoUpdater` getter: this is a Windows-only app, and Node's
 * static named-export detection does not see that getter in a packaged bundle (q2-launcher hit
 * exactly that); a plain class export has no such trap, `default` is the fallback either way.
 */
async function createNsisUpdater(): Promise<NsisUpdaterLike> {
  const mod = (await import('electron-updater')) as unknown as {
    NsisUpdater?: new () => NsisUpdaterLike;
    default?: { NsisUpdater?: new () => NsisUpdaterLike };
  };
  const NsisUpdater = mod.NsisUpdater ?? mod.default?.NsisUpdater;
  if (!NsisUpdater) throw new Error('electron-updater exposed no NsisUpdater');
  const updater = new NsisUpdater();
  // The service decides when to download; nothing happens behind its back.
  updater.autoDownload = false;
  // Must be true when a download completes — that is when the quit handler is armed. The
  // service turns it off again when the setting goes off; the handler re-reads it at quit.
  updater.autoInstallOnAppQuit = true;
  updater.allowPrerelease = false;
  updater.allowDowngrade = false;
  // Errors reach the service as rejections; the library's own console chatter is not needed.
  updater.logger = null;
  return updater;
}

/** The backend over a lazily created `NsisUpdater`. */
function nsisBackend(): UpdateBackend {
  let updater: Promise<NsisUpdaterLike> | null = null;
  let loaded: NsisUpdaterLike | null = null;
  let installOnQuit = true;
  const get = (): Promise<NsisUpdaterLike> => {
    updater ??= createNsisUpdater().then((instance) => {
      instance.autoInstallOnAppQuit = installOnQuit;
      loaded = instance;
      return instance;
    });
    // A failed construction is retried on the next call rather than cached forever.
    updater.catch(() => {
      updater = null;
    });
    return updater;
  };

  return {
    async check(): Promise<UpdateCheckResult> {
      const instance = await get();
      // Armed again before every check: a download started by it completes with the flag on.
      instance.autoInstallOnAppQuit = true;
      const result = await instance.checkForUpdates();
      if (!result) throw new Error('the updater is not active in this build');
      return { version: result.updateInfo.version, available: result.isUpdateAvailable === true };
    },
    async download(onProgress): Promise<void> {
      const instance = await get();
      const listener = (info: { percent: number }): void => onProgress(info.percent);
      instance.on('download-progress', listener);
      try {
        await instance.downloadUpdate();
      } finally {
        instance.removeListener('download-progress', listener);
      }
    },
    setInstallOnQuit(enabled: boolean): void {
      installOnQuit = enabled;
      if (loaded) loaded.autoInstallOnAppQuit = enabled;
    },
    installAndRestart(): void {
      if (!loaded) throw new Error('nothing has been downloaded');
      loaded.quitAndInstall(true, true);
    },
  };
}

/** The slice of `electron-updater`'s `MacUpdater` this file uses. */
export interface MacUpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowPrerelease: boolean;
  allowDowngrade: boolean;
  logger: unknown;
  checkForUpdates(): Promise<{
    isUpdateAvailable?: boolean;
    updateInfo: { version: string; files?: ReadonlyArray<{ url?: unknown; sha512?: unknown }> };
  } | null>;
  downloadUpdate(): Promise<unknown>;
  on(event: 'download-progress', listener: (info: { percent: number }) => void): unknown;
  on(event: 'update-downloaded', listener: (event: { downloadedFile?: unknown }) => void): unknown;
  removeListener(event: 'download-progress', listener: (info: { percent: number }) => void): unknown;
  removeListener(event: 'update-downloaded', listener: (event: { downloadedFile?: unknown }) => void): unknown;
}

/**
 * After a download the library would hand the zip to Squirrel.Mac through a loopback server it
 * starts for that purpose. Squirrel cannot install an update for an app that is signed ad hoc,
 * and this app opens no listening socket (N1). So the step is replaced by its one useful line:
 * announce the file. The two names are the library's internals (electron-updater 6.8);
 * `test/unit/macUpdater.test.ts` reads the installed library and fails when they move, and here
 * a missing one stops the update with an error instead of falling back to the library's way.
 */
export function replaceSquirrelStep(updater: MacUpdaterLike): void {
  const seam = updater as unknown as {
    updateDownloaded?: (file: unknown, event: unknown) => Promise<unknown[]>;
    dispatchUpdateDownloaded?: (event: unknown) => void;
  };
  if (typeof seam.updateDownloaded !== 'function' || typeof seam.dispatchUpdateDownloaded !== 'function') {
    throw new Error('this electron-updater cannot hand over a downloaded update on macOS');
  }
  seam.updateDownloaded = async (_file, event) => {
    seam.dispatchUpdateDownloaded?.(event);
    return [];
  };
}

async function createMacUpdater(): Promise<MacUpdaterLike> {
  const mod = (await import('electron-updater')) as unknown as {
    MacUpdater?: new () => MacUpdaterLike;
    default?: { MacUpdater?: new () => MacUpdaterLike };
  };
  const MacUpdater = mod.MacUpdater ?? mod.default?.MacUpdater;
  if (!MacUpdater) throw new Error('electron-updater exposed no MacUpdater');
  const updater = new MacUpdater();
  updater.autoDownload = false;
  // Never armed: the library's install on quit is Squirrel.Mac. This file installs on quit itself.
  updater.autoInstallOnAppQuit = false;
  updater.allowPrerelease = false;
  updater.allowDowngrade = false;
  updater.logger = null;
  replaceSquirrelStep(updater);
  return updater;
}

/** Written by the swap when it could not replace the app (see `SWAP_SCRIPT`). */
const MAC_FAILED_FILE = 'mac-install-failed';

/** What the macOS backend works with; the real ones below, fakes in `macUpdater.test.ts`. */
export interface MacBackendDeps {
  create: () => Promise<MacUpdaterLike>;
  /** Why the app cannot be replaced where it is; null when it can. */
  blocker: () => string | null;
  digest: (file: string) => Promise<string>;
  stage: (zip: string, version: string) => Promise<StagedUpdate>;
  swap: (staged: StagedUpdate, options: { relaunch: boolean; marker: string }) => void;
  onWillQuit: (listener: () => void) => void;
  quit: () => void;
}

const MAC_DEPS: MacBackendDeps = {
  create: createMacUpdater,
  blocker: () => installBlocker(),
  digest: fileSha512,
  stage: stageUpdate,
  swap: startSwap,
  onWillQuit: (listener) => {
    app.on('will-quit', listener);
  },
  quit: () => app.quit(),
};

/** The backend for macOS: the library finds and downloads, `macInstall.ts` installs. */
export function macBackend(dataDir: string, deps: MacBackendDeps = MAC_DEPS): UpdateBackend {
  let updater: Promise<MacUpdaterLike> | null = null;
  let installOnQuit = true;
  let found: { version: string; digests: string[] } | null = null;
  let staged: StagedUpdate | null = null;
  let swapping = false;
  const marker = join(dataDir, 'updates', MAC_FAILED_FILE);

  const get = (): Promise<MacUpdaterLike> => {
    updater ??= deps.create();
    // A failed construction is retried on the next call rather than cached forever.
    updater.catch(() => {
      updater = null;
    });
    return updater;
  };

  const swap = (relaunch: boolean): void => {
    if (staged === null || swapping) return;
    deps.swap(staged, { relaunch, marker });
    // Only once it runs: a swap that could not be started may be tried again at quit.
    swapping = true;
  };

  // Install on quit: the unpacked update goes in once the app has ended, and the app stays closed.
  deps.onWillQuit(() => {
    if (!installOnQuit) return;
    try {
      swap(false);
    } catch {
      // The update stays unpacked; the next start downloads and offers it again.
    }
  });

  return {
    async check(): Promise<UpdateCheckResult> {
      const instance = await get();
      const result = await instance.checkForUpdates();
      if (!result) throw new Error('the updater is not active in this build');
      found = { version: result.updateInfo.version, digests: zipDigests(result.updateInfo.files) };
      return { version: result.updateInfo.version, available: result.isUpdateAvailable === true };
    },
    async download(onProgress): Promise<void> {
      // Before anything is fetched: an app that cannot be replaced where it is says why.
      const blocked = deps.blocker();
      if (blocked !== null) throw new Error(blocked);
      if (found === null) throw new Error('no update was found to download');
      const expected = found;
      if (staged !== null && staged.version === expected.version) return;
      const instance = await get();
      const got: { file: string | null } = { file: null };
      const progress = (info: { percent: number }): void => onProgress(info.percent);
      const downloaded = (event: { downloadedFile?: unknown }): void => {
        if (typeof event.downloadedFile === 'string') got.file = event.downloadedFile;
      };
      instance.on('download-progress', progress);
      instance.on('update-downloaded', downloaded);
      try {
        await instance.downloadUpdate();
      } finally {
        instance.removeListener('download-progress', progress);
        instance.removeListener('update-downloaded', downloaded);
      }
      if (got.file === null) throw new Error('the update was downloaded but not handed over');
      // The library checked the digest while it downloaded; this is the app's own look at the
      // file it is about to unpack, against the list the release published.
      const digest = await deps.digest(got.file);
      if (!expected.digests.includes(digest)) throw new Error('the downloaded update does not match the release (SHA-512)');
      staged = await deps.stage(got.file, expected.version);
    },
    setInstallOnQuit(enabled: boolean): void {
      installOnQuit = enabled;
    },
    installAndRestart(): void {
      if (staged === null) throw new Error('nothing has been downloaded');
      swap(true);
      deps.quit();
    },
  };
}

export interface CreateUpdaterOptions {
  enabled: boolean;
  onChange: (status: UpdateStatus) => void;
  /** The app's data folder: where a failed macOS install leaves its marker. */
  dataDir: string;
}

/**
 * The update service for this run, or null where no update can be applied (dev, unpackaged,
 * neither Windows nor macOS). A download that completes while the app runs is offered once with
 * a dialog; "Later" leaves it to install quietly on the next quit.
 */
export function createUpdater(options: CreateUpdaterOptions): UpdateService | null {
  if (!app.isPackaged || (process.platform !== 'win32' && process.platform !== 'darwin')) return null;
  const service: UpdateService = new UpdateService({
    backend: process.platform === 'darwin' ? macBackend(options.dataDir) : nsisBackend(),
    currentVersion: app.getVersion(),
    enabled: options.enabled,
    onChange: options.onChange,
    onReady: (version) => {
      void askToInstall(version).then((install) => {
        if (install) service.installAndRestart();
      });
    },
  });
  return service;
}

async function askToInstall(version: string): Promise<boolean> {
  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: 'Scrum Control',
    message: `Scrum Control ${withV(version)} is ready to install`,
    detail:
      'Install it now and restart Scrum Control? Choose Later and it installs quietly the next ' +
      'time Scrum Control quits.',
    buttons: ['Install and restart', 'Later'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  return response === 0;
}

/** Where a version can be fetched by hand: the repository's latest release. */
const RELEASES_URL = 'https://github.com/Hantsch/claude/releases/latest';

/**
 * macOS: says once that the last update could not be installed, and offers the download page.
 * The swap runs after the app has quit, so this start is the first moment anyone can be told.
 * Never throws.
 */
export async function reportFailedMacInstall(dataDir: string): Promise<void> {
  if (process.platform !== 'darwin' || !app.isPackaged) return;
  const file = join(dataDir, 'updates', MAC_FAILED_FILE);
  let version: string;
  try {
    if (!existsSync(file)) return;
    version = readFileSync(file, 'utf8').trim().slice(0, 40);
    unlinkSync(file);
  } catch {
    return;
  }
  try {
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      title: 'Scrum Control',
      message: `Scrum Control could not update itself${version ? ` to ${withV(version)}` : ''}`,
      detail:
        'macOS did not let it replace the app, so the version you had is still there. Keep Scrum Control in the ' +
        'Applications folder; if macOS asked whether Scrum Control may update or delete other apps, allow it under ' +
        'System Settings > Privacy & Security > App Management. You can also install the new version by hand.',
      buttons: ['Open the download page', 'OK'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (response === 0) await shell.openExternal(RELEASES_URL);
  } catch {
    // A dialog that cannot be shown costs the notice, nothing else.
  }
}

/** The marker that carries "which version ran last" to the next start. */
const LAST_VERSION_FILE = 'last-version.json';

/**
 * Shows "Updated to vX.Y.Z" once, on the first start of a newer version than the one that ran
 * before. Packaged builds only; the very first run of an install only records its version.
 * Never throws — a marker that cannot be read or written costs the toast, nothing else.
 */
export function announceUpdatedVersion(dataDir: string): void {
  if (!app.isPackaged) return;
  const current = app.getVersion();
  const dir = join(dataDir, 'updates');
  const file = join(dir, LAST_VERSION_FILE);
  let previous: string | null = null;
  try {
    if (existsSync(file)) {
      const raw: unknown = JSON.parse(readFileSync(file, 'utf8'));
      const version = raw && typeof raw === 'object' ? (raw as { version?: unknown }).version : undefined;
      if (typeof version === 'string') previous = version;
    }
  } catch {
    previous = null;
  }
  if (previous === current) return;
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, `${JSON.stringify({ version: current }, null, 2)}\n`);
  } catch {
    return;
  }
  if (previous === null || !Notification.isSupported()) return;
  new Notification({ title: 'Scrum Control', body: `Updated to ${withV(current)}`, silent: true }).show();
}

/** `1.3.0` and `v1.3.0` both read as `v1.3.0`. */
function withV(version: string): string {
  return /^v/i.test(version) ? version : `v${version}`;
}
