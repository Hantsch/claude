/**
 * The main window: what it is created with (frameless, hardened, bounds from the data dir), how
 * it is told which view to show, which events reach the renderer, the shortcut and the taskbar
 * flash. Electron is replaced by a fake window that records what it was asked to do.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  state: { dark: true },
  windows: [] as any[],
  saved: [] as unknown[],
  handlers: new Map<string, (...args: any[]) => unknown>(),
}));

vi.mock('electron', () => {
  class FakeWindow {
    options: any;
    sent: Array<[string, unknown]> = [];
    listeners = new Map<string, Array<() => void>>();
    destroyed = false;
    minimized = false;
    maximized = false;
    focused = false;
    visible = false;
    show = vi.fn(() => {
      this.visible = true;
    });
    showInactive = vi.fn(() => {
      this.visible = true;
    });
    focus = vi.fn(() => {
      this.focused = true;
    });
    restore = vi.fn(() => {
      this.minimized = false;
    });
    flashFrame = vi.fn();
    setOverlayIcon = vi.fn();
    bg: string | null = null;
    webContents = {
      send: (channel: string, payload: unknown) => this.sent.push([channel, payload]),
      setWindowOpenHandler: vi.fn(),
      on: vi.fn(),
    };
    constructor(options: any) {
      this.options = options;
      h.windows.push(this);
    }
    on(event: string, fn: () => void) {
      this.listeners.set(event, [...(this.listeners.get(event) ?? []), fn]);
      return this;
    }
    once(event: string, fn: () => void) {
      return this.on(event, fn);
    }
    emit(event: string) {
      for (const fn of this.listeners.get(event) ?? []) fn();
    }
    isDestroyed() {
      return this.destroyed;
    }
    isMinimized() {
      return this.minimized;
    }
    isMaximized() {
      return this.maximized;
    }
    isFocused() {
      return this.focused;
    }
    isVisible() {
      return this.visible;
    }
    minimize = vi.fn(() => {
      this.minimized = true;
    });
    maximize = vi.fn(() => {
      this.maximized = true;
    });
    unmaximize = vi.fn(() => {
      this.maximized = false;
    });
    getNormalBounds() {
      return { x: 10, y: 20, width: 1100, height: 700 };
    }
    setBackgroundColor(color: string) {
      this.bg = color;
    }
    close() {
      this.emit('close');
      this.destroyed = true;
      this.emit('closed');
    }
    loadURL = vi.fn(async () => undefined);
    loadFile = vi.fn(async () => undefined);
  }
  return {
    BrowserWindow: FakeWindow,
    nativeTheme: {
      get shouldUseDarkColors() {
        return h.state.dark;
      },
      on: vi.fn(),
      removeListener: vi.fn(),
    },
    screen: {
      getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }],
      getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }),
    },
    shell: { openExternal: vi.fn() },
    app: { isPackaged: false },
    ipcMain: { handle: (channel: string, fn: (...args: any[]) => unknown) => h.handlers.set(channel, fn) },
    clipboard: {},
    dialog: {},
  };
});

vi.mock('../../src/main/icon-assets.ts', () => ({ appIcon: () => undefined, applyTaskbarIcon: () => {} }));
vi.mock('../../src/main/windowState.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/main/windowState.ts')>()),
  loadWindowState: () => null,
  saveWindowState: (_dir: string, state: unknown) => h.saved.push(state),
}));

const { WindowManager } = await import('../../src/main/windows.ts');
const { registerIpc } = await import('../../src/main/ipc.ts');

function manager(extra: Partial<ConstructorParameters<typeof WindowManager>[0]> = {}) {
  return new WindowManager({
    rendererDir: 'renderer',
    devServerUrl: 'http://localhost:5173',
    preload: 'preload.cjs',
    userDataDir: 'userdata',
    // The suite describes the Windows window whatever machine runs it; macOS has its own tests.
    platform: 'win32',
    ...extra,
  });
}

const navigates = (w: any) => w.sent.filter(([c]: [string]) => c === 'cc:navigate');

beforeEach(() => {
  h.windows.length = 0;
  h.saved.length = 0;
  h.handlers.clear();
  h.state.dark = true;
  vi.useRealTimers();
});

describe('creating the window', () => {
  it('is frameless, not transparent, sized 1280 x 800 with a 980 x 620 minimum, and hidden until ready', () => {
    manager().openMain();
    expect(h.windows).toHaveLength(1);
    const { options } = h.windows[0];
    expect(options).toMatchObject({ frame: false, width: 1280, height: 800, minWidth: 980, minHeight: 620, show: false, resizable: true });
    expect(options.transparent).toBeUndefined();
    expect(options.skipTaskbar).toBeUndefined();
    expect(options.alwaysOnTop).toBeUndefined();
    expect(options.webPreferences).toMatchObject({ contextIsolation: true, nodeIntegration: false, webviewTag: false });
  });

  it('loads index.html without a ?tab= query unless a view was asked for', () => {
    manager().openMain();
    expect(h.windows[0].loadURL).toHaveBeenCalledWith('http://localhost:5173/index.html');
    h.windows.length = 0;
    manager().openMain({ tab: 'projects' });
    expect(h.windows[0].loadURL).toHaveBeenCalledWith('http://localhost:5173/index.html?tab=projects');
  });

  it('follows the OS scheme for its background (the renderer\'s --bg)', () => {
    const m = manager();
    m.openMain();
    const w = h.windows[0];
    expect(w.options.backgroundColor).toBe('#0e1016');
    h.state.dark = false;
    (m as any).applyThemeToLiveWindows();
    expect(w.bg).toBe('#f3f5fa');
  });

  it('shows on ready, or stays in the taskbar when started by the login item', () => {
    manager().openMain();
    h.windows[0].emit('ready-to-show');
    expect(h.windows[0].show).toHaveBeenCalled();
    expect(h.windows[0].minimize).not.toHaveBeenCalled();

    h.windows.length = 0;
    manager().openMain(undefined, { minimized: true });
    h.windows[0].emit('ready-to-show');
    expect(h.windows[0].show).not.toHaveBeenCalled();
    expect(h.windows[0].minimize).toHaveBeenCalled();
  });
});

describe('navigation', () => {
  it('sends one cc:navigate with the whole target once the page is ready, and none without a target', () => {
    const m = manager();
    m.openMain({ tab: 'inbox', projectKey: 'c:/p', cardKey: 'c:/p#A001' });
    const w = h.windows[0];
    expect(navigates(w)).toEqual([]);
    w.emit('ready-to-show');
    expect(navigates(w)).toEqual([['cc:navigate', { tab: 'inbox', projectKey: 'c:/p', cardKey: 'c:/p#A001', storyId: null }]]);

    h.windows.length = 0;
    manager().openMain();
    h.windows[0].emit('ready-to-show');
    expect(navigates(h.windows[0])).toEqual([]);
  });

  it('a second open restores, shows and focuses the same window, and navigates when asked to', () => {
    const m = manager();
    m.openMain();
    const w = h.windows[0];
    w.minimized = true;
    m.openMain({ tab: 'settings' });
    expect(h.windows).toHaveLength(1);
    expect(w.restore).toHaveBeenCalled();
    expect(w.show).toHaveBeenCalled();
    expect(w.focus).toHaveBeenCalled();
    expect(navigates(w)).toEqual([['cc:navigate', { tab: 'settings', projectKey: null, cardKey: null, storyId: null }]]);

    w.sent.length = 0;
    m.openMain();
    expect(navigates(w)).toEqual([]);
  });
});

describe('window state and controls', () => {
  it('broadcasts the state on maximize, unmaximize, focus, blur, restore and minimize', () => {
    const m = manager();
    m.openMain();
    const w = h.windows[0];
    w.sent.length = 0;
    w.focused = true;
    for (const event of ['maximize', 'unmaximize', 'focus', 'blur', 'restore', 'minimize']) w.emit(event);
    expect(w.sent.map(([c]: [string]) => c)).toEqual(Array(6).fill('cc:window-state'));
    expect(m.state()).toEqual({ maximized: false, focused: true });
  });

  it('minimizes, toggles maximize and closes; the state is empty without a window', () => {
    const m = manager();
    expect(m.state()).toEqual({ maximized: false, focused: false });
    m.openMain();
    const w = h.windows[0];
    m.minimize();
    expect(w.minimize).toHaveBeenCalled();
    m.toggleMaximize();
    expect(w.maximize).toHaveBeenCalled();
    m.toggleMaximize();
    expect(w.unmaximize).toHaveBeenCalled();
    m.close();
    expect(w.destroyed).toBe(true);
    expect(m.getMain()).toBeNull();
  });

  it('the IPC handlers call the manager', () => {
    const m = manager();
    registerIpc({ windows: m } as never);
    m.openMain();
    h.handlers.get('cc:window-minimize')!({});
    expect(h.windows[0].minimize).toHaveBeenCalled();
    expect(h.handlers.get('cc:get-window-state')!({})).toEqual({ maximized: false, focused: false });
    h.handlers.get('cc:window-close')!({});
    expect(h.windows[0].destroyed).toBe(true);
  });

  it('saves the normal bounds and the maximized flag on resize, move and close, debounced', () => {
    vi.useFakeTimers();
    manager().openMain();
    const w = h.windows[0];
    const normal = { x: 10, y: 20, width: 1100, height: 700, maximized: false };

    w.emit('resize');
    expect(h.saved).toEqual([]);
    vi.advanceTimersByTime(500);
    expect(h.saved).toEqual([normal]);

    w.maximized = true;
    w.emit('move');
    vi.advanceTimersByTime(500);
    expect(h.saved[1]).toEqual({ ...normal, maximized: true });

    w.emit('close');
    expect(h.saved).toHaveLength(3);
  });
});

describe('the shortcut and the taskbar', () => {
  it('brings the window forward, and minimizes it when it already has the focus', () => {
    const m = manager();
    m.toggleFromShortcut();
    expect(h.windows).toHaveLength(1);
    const w = h.windows[0];
    w.visible = true;
    w.focused = false;
    m.toggleFromShortcut();
    expect(w.focus).toHaveBeenCalled();
    expect(w.minimize).not.toHaveBeenCalled();
    w.focused = true;
    m.toggleFromShortcut();
    expect(w.minimize).toHaveBeenCalledTimes(1);
  });

  it('flashes only while the window is not focused, and stops on focus', () => {
    const m = manager();
    m.openMain();
    const w = h.windows[0];
    w.focused = true;
    m.flash();
    expect(w.flashFrame).not.toHaveBeenCalled();
    w.focused = false;
    m.flash();
    expect(w.flashFrame).toHaveBeenCalledWith(true);
    w.emit('focus');
    expect(w.flashFrame).toHaveBeenLastCalledWith(false);
  });

  it('puts the overlay on the window, and clears it with null', () => {
    const m = manager();
    m.openMain();
    m.setOverlay(null, '');
    expect(h.windows[0].setOverlayIcon).toHaveBeenCalledWith(null, '');
  });

  it('macOS: keeps the traffic lights, counts on the dock icon and bounces it once', () => {
    const dock = { setBadge: vi.fn(), bounce: vi.fn(() => 1) };
    const m = manager({ platform: 'darwin', dock });
    m.openMain();
    const w = h.windows[0];
    expect(w.options).toMatchObject({ titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 11 }, show: false });
    expect(w.options.frame).toBeUndefined();

    // `setOverlayIcon` exists on Windows only: nothing may call it here.
    m.setOverlay(null, '3 need you', '3');
    m.setOverlay(null, '');
    expect(dock.setBadge.mock.calls).toEqual([['3'], ['']]);
    expect(w.setOverlayIcon).not.toHaveBeenCalled();
    w.emit('ready-to-show');
    expect(w.setOverlayIcon).not.toHaveBeenCalled();

    m.flash();
    expect(dock.bounce).toHaveBeenCalledWith('informational');
    expect(w.flashFrame).not.toHaveBeenCalled();
    w.focused = true;
    m.flash();
    expect(dock.bounce).toHaveBeenCalledTimes(1);
  });

  it('macOS without a dock (a helper process, a test run) does nothing instead of failing', () => {
    const m = manager({ platform: 'darwin', dock: null });
    m.openMain();
    expect(() => {
      m.setOverlay(null, '', '2');
      m.flash();
    }).not.toThrow();
  });
});
