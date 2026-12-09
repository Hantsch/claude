/**
 * The main window: the one surface of the app (§8). Frameless, with the renderer's own title
 * bar and the native resize borders, and in the taskbar like any other application. On macOS the
 * window keeps the system's own buttons (the traffic lights) over that title bar, and the count
 * of what needs the owner sits on the dock icon instead of the taskbar button.
 *
 * It is locked down per §3: `contextIsolation: true`, `nodeIntegration: false`, no filesystem
 * access from the renderer, and navigation to anything but the bundled document is refused -
 * the app has no network features of its own (N1).
 */

import { app, BrowserWindow, nativeTheme, screen, shell, type NativeImage } from 'electron';
import { join } from 'node:path';
import { IPC, type MainTab, type NavigateTarget, type WindowState } from '../shared/ipc.ts';
import { appIcon, applyTaskbarIcon } from './icon-assets.ts';
import { confinePrototypeFrames } from './prototypes.ts';
import { loadWindowState, mainWindowOptions, restoreWindowState, saveWindowState } from './windowState.ts';

export type { MainTab };

/**
 * Window `backgroundColor` is painted before the renderer runs, so it has to be picked from the
 * OS scheme directly rather than waiting on CSS. These are the renderer's `--bg` in both
 * themes (`styles.css`), kept in one place so the two cannot drift apart.
 */
export const MAIN_WINDOW_BG = { dark: '#0e1016', light: '#f3f5fa' };

/** How long after the last resize or move the bounds are written. */
const SAVE_DEBOUNCE_MS = 500;

export interface WindowManagerOptions {
  /** Directory of the built renderer output, or the dev-server URL. */
  rendererDir: string;
  devServerUrl: string | null;
  preload: string;
  /** Where the window's remembered bounds live. */
  userDataDir: string;
  /** The platform the window is built for. Defaults to the one the app runs on; tests set it. */
  platform?: NodeJS.Platform;
  /** The macOS dock. Defaults to the app's own; tests set it. */
  dock?: DockLike | null;
}

/** The two things the app asks of the macOS dock. */
export interface DockLike {
  setBadge(text: string): void;
  bounce(type?: 'critical' | 'informational'): number;
}

/** Where the traffic lights sit in the renderer's 36px title bar. */
export const TRAFFIC_LIGHTS = { x: 14, y: 11 };

export interface OpenMainOptions {
  /** Open in the taskbar without taking the focus (the login item). Only for a new window. */
  minimized?: boolean;
}

export class WindowManager {
  private readonly options: WindowManagerOptions;
  private main: BrowserWindow | null = null;
  private flashing = false;
  /** The last overlay asked for; applied again to a window created after the request. */
  private overlay: { image: NativeImage | null; description: string } = { image: null, description: '' };
  private readonly platform: NodeJS.Platform;
  private readonly onThemeUpdated = (): void => this.applyThemeToLiveWindows();

  constructor(options: WindowManagerOptions) {
    this.options = options;
    this.platform = options.platform ?? process.platform;
    nativeTheme.on('updated', this.onThemeUpdated);
  }

  private dock(): DockLike | null {
    if (this.platform !== 'darwin') return null;
    return this.options.dock !== undefined ? this.options.dock : (app.dock ?? null);
  }

  /** Undoes the `nativeTheme` subscription taken in the constructor - call on app teardown. */
  destroy(): void {
    nativeTheme.removeListener('updated', this.onThemeUpdated);
  }

  private applyThemeToLiveWindows(): void {
    if (this.main && !this.main.isDestroyed()) {
      this.main.setBackgroundColor(nativeTheme.shouldUseDarkColors ? MAIN_WINDOW_BG.dark : MAIN_WINDOW_BG.light);
    }
  }

  getMain(): BrowserWindow | null {
    return this.main && !this.main.isDestroyed() ? this.main : null;
  }

  /**
   * Creates the window, or brings the existing one forward (restored if minimized). With a
   * `target` the renderer is told which view to show: one `cc:navigate` message carrying the
   * whole target, delivered once the page can receive it. Without one the window keeps the view
   * it has (its own default on a first open), and no `?tab=` is set.
   */
  openMain(target?: Partial<NavigateTarget>, options: OpenMainOptions = {}): BrowserWindow {
    const full: NavigateTarget | null = target?.tab
      ? { tab: target.tab, projectKey: target.projectKey ?? null, cardKey: target.cardKey ?? null, storyId: target.storyId ?? null }
      : null;

    const existing = this.getMain();
    if (existing) {
      // `show()` does not un-minimize: a window minimized to the taskbar would stay there.
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      if (full) existing.webContents.send(IPC.navigate, full);
      return existing;
    }

    const { userDataDir } = this.options;
    const restored = restoreWindowState(
      loadWindowState(userDataDir),
      screen.getAllDisplays().map((d) => d.workArea),
      screen.getPrimaryDisplay().workArea,
    );
    const window = new BrowserWindow({
      ...mainWindowOptions(restored),
      show: false,
      // macOS: the content reaches under the title bar and the system's buttons stay, in the
      // renderer's title bar. Elsewhere there is no frame and the renderer draws the buttons.
      ...(this.platform === 'darwin'
        ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: TRAFFIC_LIGHTS }
        : { frame: false }),
      backgroundColor: nativeTheme.shouldUseDarkColors ? MAIN_WINDOW_BG.dark : MAIN_WINDOW_BG.light,
      title: 'Scrum Control',
      icon: appIcon(),
      autoHideMenuBar: true,
      webPreferences: this.webPreferences(),
    });

    this.harden(window);
    applyTaskbarIcon(window);
    window.once('ready-to-show', () => {
      if (restored.maximized) window.maximize();
      if (options.minimized) window.showInactive();
      else window.show();
      if (options.minimized) window.minimize();
      if (full) window.webContents.send(IPC.navigate, full);
      if (this.platform === 'win32' && this.overlay.image) window.setOverlayIcon(this.overlay.image, this.overlay.description);
      this.sendState(window);
    });

    // getNormalBounds, not getBounds: a maximized window must not remember its maximized size.
    const save = (): void => {
      if (!window.isDestroyed()) {
        saveWindowState(userDataDir, { ...window.getNormalBounds(), maximized: window.isMaximized() });
      }
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    const saveSoon = (): void => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        save();
      }, SAVE_DEBOUNCE_MS);
    };
    window.on('resize', saveSoon);
    window.on('move', saveSoon);
    window.on('close', () => {
      if (timer) clearTimeout(timer);
      timer = null;
      save();
    });

    const stateChanged = (): void => this.sendState(window);
    window.on('maximize', stateChanged);
    window.on('unmaximize', stateChanged);
    window.on('blur', stateChanged);
    window.on('restore', stateChanged);
    window.on('minimize', stateChanged);
    window.on('focus', () => {
      this.stopFlash();
      this.sendState(window);
    });
    window.on('closed', () => {
      this.main = null;
      this.flashing = false;
    });

    void this.load(window, 'index.html', full ? `?tab=${full.tab}` : '');
    this.main = window;
    return window;
  }

  state(): WindowState {
    const window = this.getMain();
    return window
      ? { maximized: window.isMaximized(), focused: window.isFocused() }
      : { maximized: false, focused: false };
  }

  private sendState(window: BrowserWindow): void {
    if (window.isDestroyed()) return;
    window.webContents.send(IPC.windowStateChanged, {
      maximized: window.isMaximized(),
      focused: window.isFocused(),
    } satisfies WindowState);
  }

  minimize(): void {
    this.getMain()?.minimize();
  }

  toggleMaximize(): void {
    const window = this.getMain();
    if (!window) return;
    if (window.isMaximized()) window.unmaximize();
    else window.maximize();
  }

  /** Closing the window ends the app: the caller listens for it. */
  close(): void {
    this.getMain()?.close();
  }

  /** The global shortcut: bring the window forward from anywhere, minimize it when it already has the focus. */
  toggleFromShortcut(): void {
    const window = this.getMain();
    if (window && window.isVisible() && !window.isMinimized() && window.isFocused()) {
      window.minimize();
      return;
    }
    this.openMain();
  }

  /**
   * The count of what needs the owner: an overlay on the taskbar button (Windows), the badge of
   * the dock icon (macOS, `label` is its text). Null and an empty label clear it. `setOverlayIcon`
   * exists on Windows only, so no other platform may reach it.
   */
  setOverlay(image: NativeImage | null, description: string, label = ''): void {
    this.overlay = { image, description };
    if (this.platform === 'darwin') this.dock()?.setBadge(label);
    else if (this.platform === 'win32') this.getMain()?.setOverlayIcon(image, description);
  }

  /**
   * Flashes the taskbar button until the window gets the focus; on macOS the dock icon bounces
   * once instead (`flashFrame` there bounces until the app is activated). A no-op while the
   * window has the focus.
   */
  flash(): void {
    const window = this.getMain();
    if (!window || window.isFocused()) return;
    if (this.platform === 'darwin') {
      this.dock()?.bounce('informational');
      return;
    }
    this.flashing = true;
    window.flashFrame(true);
  }

  private stopFlash(): void {
    if (!this.flashing) return;
    this.flashing = false;
    this.getMain()?.flashFrame(false);
  }

  private webPreferences(): Electron.WebPreferences {
    return {
      preload: this.options.preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: false,
      spellcheck: false,
    };
  }

  private async load(window: BrowserWindow, file: string, query: string): Promise<void> {
    if (this.options.devServerUrl) {
      await window.loadURL(`${this.options.devServerUrl}/${file}${query}`);
    } else {
      await window.loadFile(join(this.options.rendererDir, file), {
        search: query.replace(/^\?/, ''),
      });
    }
  }

  /** No in-app navigation, no popups, no new windows. External links go to the browser. */
  private harden(window: BrowserWindow): void {
    window.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    window.webContents.on('will-navigate', (event, url) => {
      const allowed = this.options.devServerUrl && url.startsWith(this.options.devServerUrl);
      if (!allowed) event.preventDefault();
    });
    confinePrototypeFrames(window.webContents);
  }
}
