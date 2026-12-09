/**
 * The macOS update backend (CONCEPT §9): the library finds and downloads, the app checks the
 * file and installs it itself. Against fakes for the library and the install; plus the two
 * names of the installed library this depends on, read from its files.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { isPackaged: false, on: vi.fn(), quit: vi.fn(), getVersion: () => '1.0.0' },
  dialog: { showMessageBox: vi.fn() },
  Notification: class {},
  shell: { openExternal: vi.fn() },
}));

const { macBackend, replaceSquirrelStep } = await import('../../src/main/updater.ts');
type Deps = import('../../src/main/updater.ts').MacBackendDeps;
type Updater = import('../../src/main/updater.ts').MacUpdaterLike;

const ZIP = '/Users/me/Library/Caches/scrum-control-updater/pending/ScrumControl-1.2.3-arm64-mac.zip';
const STAGED = { stage: '/cache/pending/staged-1.2.3', app: '/cache/pending/staged-1.2.3/Scrum Control.app', version: '1.2.3' };

/** The library, as far as the backend uses it: a check result, and a download that announces a file. */
function fakeUpdater(options: { file?: unknown; available?: boolean } = {}) {
  const listeners = new Map<string, Set<(payload: never) => void>>();
  const updater = {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    allowPrerelease: false,
    allowDowngrade: false,
    logger: null,
    downloads: 0,
    async checkForUpdates() {
      return {
        isUpdateAvailable: options.available ?? true,
        updateInfo: {
          version: '1.2.3',
          files: [
            { url: 'ScrumControl-1.2.3-arm64-mac.zip', sha512: 'ARM' },
            { url: 'ScrumControl-1.2.3-x64-mac.zip', sha512: 'X64' },
            { url: 'ScrumControl-1.2.3-arm64-mac.dmg', sha512: 'DMG' },
          ],
        },
      };
    },
    async downloadUpdate() {
      updater.downloads += 1;
      for (const listener of listeners.get('download-progress') ?? []) listener({ percent: 50 } as never);
      for (const listener of listeners.get('update-downloaded') ?? []) {
        listener({ version: '1.2.3', downloadedFile: 'file' in options ? options.file : ZIP } as never);
      }
      return [];
    },
    on(event: string, listener: (payload: never) => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(listener);
      return updater;
    },
    removeListener(event: string, listener: (payload: never) => void) {
      listeners.get(event)?.delete(listener);
      return updater;
    },
    listening: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
  return updater;
}

function setup(extra: Partial<Deps> = {}, options: { file?: unknown; available?: boolean } = {}) {
  const updater = fakeUpdater(options);
  const quitListeners: Array<() => void> = [];
  const deps = {
    create: vi.fn(async () => updater as unknown as Updater),
    blocker: vi.fn(() => null as string | null),
    digest: vi.fn(async () => 'ARM'),
    stage: vi.fn(async () => STAGED),
    swap: vi.fn(),
    onWillQuit: (listener: () => void) => {
      quitListeners.push(listener);
    },
    quit: vi.fn(),
    ...extra,
  };
  const backend = macBackend('/Users/me/Library/Application Support/scrum-control', deps as Deps);
  return { backend, deps, updater, willQuit: () => quitListeners.forEach((listener) => listener()) };
}

const MARKER = join('/Users/me/Library/Application Support/scrum-control', 'updates', 'mac-install-failed');

describe('the macOS update backend', () => {
  it('checks through the library and reports what it found', async () => {
    const { backend, deps } = setup();
    expect(await backend.check()).toEqual({ version: '1.2.3', available: true });
    expect(deps.create).toHaveBeenCalledTimes(1);
    await backend.check();
    // One updater for the run.
    expect(deps.create).toHaveBeenCalledTimes(1);
  });

  it('downloads, compares the file with the release and unpacks it - and replaces nothing yet', async () => {
    const { backend, deps, updater } = setup();
    await backend.check();
    const progress: number[] = [];
    await backend.download((percent) => progress.push(percent));
    expect(progress).toEqual([50]);
    expect(deps.digest).toHaveBeenCalledWith(ZIP);
    expect(deps.stage).toHaveBeenCalledWith(ZIP, '1.2.3');
    expect(deps.swap).not.toHaveBeenCalled();
    expect(deps.quit).not.toHaveBeenCalled();
    // No listener is left on the library.
    expect(updater.listening()).toBe(0);
    // The same version is not fetched or unpacked twice in one run.
    await backend.download(() => undefined);
    expect(updater.downloads).toBe(1);
    expect(deps.stage).toHaveBeenCalledTimes(1);
  });

  it('accepts the zip of either processor, and nothing that is not a zip of the release', async () => {
    const intel = setup({ digest: vi.fn(async () => 'X64') });
    await intel.backend.check();
    await intel.backend.download(() => undefined);
    expect(intel.deps.stage).toHaveBeenCalledTimes(1);

    for (const digest of ['DMG', 'something else']) {
      const wrong = setup({ digest: vi.fn(async () => digest) });
      await wrong.backend.check();
      await expect(wrong.backend.download(() => undefined)).rejects.toThrow(/does not match the release/);
      expect(wrong.deps.stage).not.toHaveBeenCalled();
      expect(() => wrong.backend.installAndRestart()).toThrow(/nothing has been downloaded/);
    }
  });

  it('says why before it fetches anything when the app cannot be replaced where it is', async () => {
    const { backend, deps, updater } = setup({ blocker: vi.fn(() => 'Move Scrum Control to the Applications folder.') });
    await backend.check();
    await expect(backend.download(() => undefined)).rejects.toThrow('Move Scrum Control to the Applications folder.');
    expect(updater.downloads).toBe(0);
    expect(deps.stage).not.toHaveBeenCalled();
  });

  it('fails in words when there was no check, no file, or an update that is not this app', async () => {
    const unchecked = setup();
    await expect(unchecked.backend.download(() => undefined)).rejects.toThrow(/no update was found/);

    const noFile = setup({}, { file: undefined });
    await noFile.backend.check();
    await expect(noFile.backend.download(() => undefined)).rejects.toThrow(/not handed over/);
    expect(noFile.updater.listening()).toBe(0);

    const foreign = setup({
      stage: vi.fn(async () => {
        throw new Error('The update could not be used: the update is not Scrum Control (com.example.other).');
      }),
    });
    await foreign.backend.check();
    await expect(foreign.backend.download(() => undefined)).rejects.toThrow(/is not Scrum Control/);
    foreign.willQuit();
    expect(foreign.deps.swap).not.toHaveBeenCalled();
  });

  it('"Install and restart": starts the swap with a relaunch, then quits - and the quit does not swap again', async () => {
    const { backend, deps, willQuit } = setup();
    await backend.check();
    await backend.download(() => undefined);
    backend.installAndRestart();
    expect(deps.swap).toHaveBeenCalledWith(STAGED, { relaunch: true, marker: MARKER });
    expect(deps.quit).toHaveBeenCalledTimes(1);
    willQuit();
    expect(deps.swap).toHaveBeenCalledTimes(1);
  });

  it('on an ordinary quit: installs without starting the app again', async () => {
    const { backend, deps, willQuit } = setup();
    await backend.check();
    await backend.download(() => undefined);
    willQuit();
    expect(deps.swap).toHaveBeenCalledWith(STAGED, { relaunch: false, marker: MARKER });
    expect(deps.quit).not.toHaveBeenCalled();
  });

  it('installs nothing on quit with the setting off, with nothing downloaded, or when the swap cannot start', async () => {
    const off = setup();
    await off.backend.check();
    await off.backend.download(() => undefined);
    off.backend.setInstallOnQuit(false);
    off.willQuit();
    expect(off.deps.swap).not.toHaveBeenCalled();
    // The button still works with the setting off: it is the owner's own click.
    off.backend.installAndRestart();
    expect(off.deps.swap).toHaveBeenCalledTimes(1);

    const empty = setup();
    await empty.backend.check();
    empty.willQuit();
    expect(empty.deps.swap).not.toHaveBeenCalled();

    const broken = setup({
      swap: vi.fn(() => {
        throw new Error('The update was not installed: the app has no process id.');
      }),
    });
    await broken.backend.check();
    await broken.backend.download(() => undefined);
    // A quit never throws; the button reports and does not quit.
    expect(() => broken.willQuit()).not.toThrow();
    expect(() => broken.backend.installAndRestart()).toThrow(/was not installed/);
    expect(broken.deps.quit).not.toHaveBeenCalled();
  });

  it('builds the updater again after a failed construction', async () => {
    let calls = 0;
    const good = fakeUpdater();
    const { backend } = setup({
      create: vi.fn(async () => {
        calls += 1;
        if (calls === 1) throw new Error('electron-updater exposed no MacUpdater');
        return good as unknown as Updater;
      }),
    });
    await expect(backend.check()).rejects.toThrow(/no MacUpdater/);
    expect(await backend.check()).toEqual({ version: '1.2.3', available: true });
  });
});

describe('the step of the library that is replaced', () => {
  it('announces the downloaded file and does nothing else', async () => {
    const events: unknown[] = [];
    const library = {
      updateDownloaded: vi.fn(async () => ['the library would start a server here']),
      dispatchUpdateDownloaded: (event: unknown) => events.push(event),
    };
    replaceSquirrelStep(library as unknown as Updater);
    const event = { version: '1.2.3', downloadedFile: ZIP };
    expect(await (library.updateDownloaded as (file: unknown, event: unknown) => Promise<unknown[]>)({ url: 'x' }, event)).toEqual([]);
    expect(events).toEqual([event]);
  });

  it('stops the update when the library no longer has that step', () => {
    expect(() => replaceSquirrelStep({ dispatchUpdateDownloaded: () => undefined } as unknown as Updater)).toThrow(/cannot hand over/);
    expect(() => replaceSquirrelStep({ updateDownloaded: async () => [] } as unknown as Updater)).toThrow(/cannot hand over/);
  });

  // The names above are the library's internals. This reads the installed files, so an update
  // of electron-updater that moves them fails here and not on somebody's Mac.
  it('is still where the installed electron-updater has it', () => {
    const require = createRequire(import.meta.url);
    const out = join(dirname(require.resolve('electron-updater/package.json')), 'out');
    const mac = readFileSync(join(out, 'MacUpdater.js'), 'utf8');
    const base = readFileSync(join(out, 'AppUpdater.js'), 'utf8');

    expect(mac).toMatch(/exports\.MacUpdater = MacUpdater;/);
    // The download ends in exactly one call of the step, with the event that names the file...
    expect(mac.match(/this\.updateDownloaded\(/g) ?? []).toHaveLength(1);
    expect(mac).toMatch(/return this\.updateDownloaded\(zipFileInfo, event\);/);
    expect(mac).toMatch(/async updateDownloaded\(zipFileInfo, event\) \{/);
    expect(base).toMatch(/downloadedFile: updateFile,/);
    // ...and the announcement is a plain emit.
    expect(base).toMatch(/dispatchUpdateDownloaded\(event\) \{\s*this\.emit\(types_1\.UPDATE_DOWNLOADED, event\);/);
    // The loopback server and Squirrel's feed are inside the replaced step and nowhere else
    // on the way from a check to a downloaded file.
    const step = mac.slice(mac.indexOf('async updateDownloaded(zipFileInfo, event) {'), mac.indexOf('handleUpdateDownloaded() {'));
    const rest = mac.replace(step, '');
    expect(step).toMatch(/createServer\)\(\)/);
    expect(step).toMatch(/\.listen\(0, "127\.0\.0\.1"/);
    expect(rest).not.toMatch(/createServer\)\(|\.listen\(|setFeedURL/);
    // Outside the step Squirrel is asked for an update only by quitAndInstall, which is never called.
    const calls = rest.match(/nativeUpdater\.(checkForUpdates|quitAndInstall)\(/g) ?? [];
    expect(rest.slice(0, rest.indexOf('quitAndInstall() {'))).not.toMatch(/nativeUpdater\.checkForUpdates\(/);
    expect(calls.length).toBeGreaterThan(0);
  });
});
