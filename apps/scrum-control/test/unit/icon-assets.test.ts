/**
 * What `icon-assets.ts` hands to the OS: the window icon and the toast logo per status, read
 * from `assets/icons` through `fs` (they live inside `app.asar` when packaged). Nothing is drawn
 * here - the taskbar overlay is `overlay.ts` - and nothing tray-related is left.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const reads: string[] = [];
let present = new Set<string>();

vi.mock('electron', () => ({
  app: { getAppPath: () => 'C:/app', isPackaged: true },
  nativeImage: {
    createFromBuffer: (buffer: Buffer) => ({ isEmpty: () => buffer.length === 0, tag: buffer.toString() }),
  },
}));

vi.mock('node:fs', () => ({
  readFileSync: (path: string) => {
    const normal = path.replace(/\\/g, '/');
    reads.push(normal);
    const name = normal.split('/').pop()!;
    if (!present.has(name)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    return Buffer.from(name);
  },
  existsSync: (path: string) => present.has(path.replace(/\\/g, '/').split('/').pop()!),
}));

const icons = await import('../../src/main/icon-assets.ts');

describe('icon-assets', () => {
  beforeEach(() => {
    reads.length = 0;
    present = new Set(['app.png', 'app-done.png']);
  });

  it('no longer knows the tray', () => {
    expect(Object.keys(icons).sort()).toEqual([
      'APP_USER_MODEL_ID',
      'appIcon',
      'applyTaskbarIcon',
      'devAppDetails',
      'runAppUserModelId',
      'toastIcon',
      'toastIconUri',
    ]);
  });

  it("a dev run never uses the installed app's ID: not for the process, not for the window", () => {
    expect(icons.runAppUserModelId(true)).toBe(icons.APP_USER_MODEL_ID);
    const dev = icons.runAppUserModelId(false);
    expect(dev).not.toBe(icons.APP_USER_MODEL_ID);

    // The window's ID is a third one: Electron's dev shortcut carries the process ID, and a
    // shortcut with the window's ID would win over the icon and the name set here.
    const details = icons.devAppDetails('C:/app', 'C:/electron.exe');
    expect(details.appId).not.toBe(icons.APP_USER_MODEL_ID);
    expect(details.appId).not.toBe(dev);
    expect(details.appIconPath?.replace(/\\/g, '/')).toBe('C:/app/assets/icons/app.ico');
    // Windows ignores the icon unless both of these come with it.
    expect(details.relaunchCommand).toBe('"C:/electron.exe" "C:/app"');
    expect(details.relaunchDisplayName).toBe('Scrum Control');
  });

  it('loads the window icon from assets/icons/app.png, once', () => {
    const first = icons.appIcon() as unknown as { tag: string };
    expect(first.tag).toBe('app.png');
    expect(icons.appIcon()).toBe(first);
    expect(reads.filter((p) => p.endsWith('/assets/icons/app.png'))).toHaveLength(1);
  });

  it('loads the toast logo named after the status, and is undefined when the art is missing', () => {
    expect((icons.toastIcon('done') as unknown as { tag: string }).tag).toBe('app-done.png');
    expect(icons.toastIcon('waiting')).toBeUndefined();
  });

  it('the toast URI points into app.asar.unpacked, where the shell can open it', () => {
    const uri = icons.toastIconUri('done');
    expect(uri).toMatch(/^file:\/\//);
    expect(uri).toContain('app-done.png');
    expect(icons.toastIconUri('waiting')).toBeNull();
  });
});
