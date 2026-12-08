/**
 * The images the main process hands to the OS (§6.5): the window icon and the toast logo per
 * notifying status, both shipped art in `assets/icons`, loaded on demand and cached.
 * `scripts/build-icons.mjs` renders them from the SVG masters in `assets/icon-src` (kept out of
 * `assets/icons`, which ships whole); the file names are the app's own status names, so nothing
 * has to translate between the art's vocabulary and the state machine's. The taskbar overlay is
 * drawn, not shipped: see `overlay.ts`.
 *
 * Files are read through `fs` rather than `nativeImage.createFromPath` because in the
 * packaged app they live inside `app.asar`, which only the patched `fs` can open.
 */

import { app, nativeImage, type AppDetailsOptions, type BrowserWindow, type NativeImage } from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { SessionStatus } from '../core/model/status.ts';

const cache = new Map<string, NativeImage>();

function read(...segments: string[]): NativeImage | null {
  try {
    const image = nativeImage.createFromBuffer(readFileSync(join(app.getAppPath(), 'assets', 'icons', ...segments)));
    return image.isEmpty() ? null : image;
  } catch {
    return null;
  }
}

/**
 * Window icon. The packaged exe carries `app.ico` and Windows takes the window icon from it,
 * but a dev run has no exe — without this the app shows Electron's own logo in the taskbar.
 */
export function appIcon(): NativeImage | undefined {
  const cached = cache.get('app');
  if (cached) return cached;
  const image = read('app.png');
  if (image) cache.set('app', image);
  return image ?? undefined;
}

/** The AppUserModelID the installed app runs under; also what its toasts are attributed to (F5). */
export const APP_USER_MODEL_ID = 'solutions.aidu.scrum-control';

/**
 * The AppUserModelID of this run: a dev run has one of its own. Windows names a taskbar button,
 * and takes its icon, from the Start Menu shortcut that carries the button's ID, and Electron
 * writes such a shortcut for the process ID (`Electron.lnk`, pointing at `electron.exe`) when a
 * dev run shows a toast. Under the installed app's ID that shortcut claimed the ID, and the
 * taskbar showed "Electron" with Electron's logo - for the dev run and for the installed app.
 */
export function runAppUserModelId(isPackaged: boolean = app.isPackaged): string {
  return isPackaged ? APP_USER_MODEL_ID : `${APP_USER_MODEL_ID}.dev`;
}

/**
 * The ID of a dev run's window. No shortcut ever carries it (toasts go out under the process ID,
 * so Electron's shortcut gets that one), which is what makes the taskbar use the relaunch
 * properties that come with it.
 */
const DEV_WINDOW_ID = `${APP_USER_MODEL_ID}.dev.window`;

/**
 * What a dev run's window tells the taskbar: its own ID, the icon and the name. Windows ignores
 * the icon unless a relaunch command and a display name are set too (the same properties Chrome
 * uses for per-profile taskbar icons).
 */
export function devAppDetails(appPath: string, execPath: string): AppDetailsOptions {
  return {
    appId: DEV_WINDOW_ID,
    appIconPath: join(appPath, 'assets', 'icons', 'app.ico'),
    appIconIndex: 0,
    relaunchCommand: `"${execPath}" "${appPath}"`,
    relaunchDisplayName: 'Scrum Control',
  };
}

/**
 * Taskbar icon for a dev run. A dev run has no exe of its own, so the button would show
 * Electron's logo even though the window icon is right. The packaged exe carries `app.ico`
 * itself and the installer's shortcut carries its AppUserModelID, so this is dev-only.
 */
export function applyTaskbarIcon(window: BrowserWindow): void {
  if (process.platform !== 'win32' || app.isPackaged) return;
  const details = devAppDetails(app.getAppPath(), process.execPath);
  if (!details.appIconPath || !existsSync(details.appIconPath)) return;
  window.setAppDetails(details);
}

/**
 * Toast logo per notifying status (F5), so a `done` and a `waiting` toast are distinguishable
 * before reading a word of them. Falls back to the app logo Windows would use anyway.
 */
export function toastIcon(status: SessionStatus): NativeImage | undefined {
  const key = `toast:${status}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const image = read(`app-${status}.png`);
  if (image) cache.set(key, image);
  return image ?? undefined;
}

/**
 * The same logo as a `file:///` URI for the `toastXml` path (D6), where Windows loads the
 * image itself instead of taking a `NativeImage` from us — so unlike `toastIcon` this only
 * works for art the shell can actually open. `app.getAppPath()` always points inside
 * `app.asar`, which the shell cannot open directly (only the patched `fs` sees in there), so
 * `assets/icons/**` is listed under `asarUnpack` in `electron-builder.yml` and actually lives
 * on disk next to the asar, under `app.asar.unpacked`; rewriting the path is what lets the
 * shell reach it. In a dev run there is no `.asar` segment to rewrite, so this is a no-op there.
 */
export function toastIconUri(status: SessionStatus): string | null {
  try {
    const appPath = join(app.getAppPath(), 'assets', 'icons', `app-${status}.png`);
    const path = appPath.replace(/\.asar([\\/])/i, '.asar.unpacked$1');
    return existsSync(path) ? pathToFileURL(path).href : null;
  } catch {
    return null;
  }
}
