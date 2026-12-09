/**
 * Jump on macOS: the app that hosts a session is found in the process table and brought forward
 * with `open`; VS Code gets a folder only when it is known to have it open; nothing throws.
 */

import { describe, expect, it, vi } from 'vitest';
import type { IdeWindowRef, SessionView } from '../../src/core/model/types.ts';
import {
  MacFocuser,
  appBundleOf,
  hostAppOf,
  isClaudeApp,
  isCodeApp,
  openArgs,
  openFolderFor,
  parseProcessTable,
} from '../../src/main/focus/mac.ts';

const CODE = '/Applications/Visual Studio Code.app';

// What `ps -axo pid=,ppid=,comm=` prints: right-aligned numbers, then a path that may hold spaces.
const PS = [
  '    1     0 /sbin/launchd',
  '  400     1 /Applications/Visual Studio Code.app/Contents/MacOS/Electron',
  '  410   400 /Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper (Plugin).app/Contents/MacOS/Code Helper (Plugin)',
  '  420   410 /bin/zsh',
  '  430   420 /Users/me/.local/bin/claude',
  '  500     1 /System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal',
  '  510   500 /usr/bin/login',
  '  520   510 -zsh',
  '  530   520 node',
  '  600     1 /Applications/Claude.app/Contents/MacOS/Claude',
  '  610   600 /Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper',
  '  620   610 /Users/me/Library/Application Support/Claude/claude-code/2.1.0/claude',
  '  700     1 /usr/sbin/cron',
  '  710   700 /usr/local/bin/claude',
  'not a row',
  '',
].join('\n');

function session(pid: number, cwd: string): SessionView {
  return { host: 'windows', cwd, pid, project: { path: cwd, name: 'x', key: cwd } } as SessionView;
}

function focuser(extra: { ide?: IdeWindowRef[]; openFolders?: string[]; open?: (args: string[]) => Promise<void> } = {}) {
  const open = vi.fn(extra.open ?? (async () => undefined));
  const f = new MacFocuser({
    ideWindows: () => extra.ide ?? [],
    openFolders: () => extra.openFolders ?? [],
    processes: async () => parseProcessTable(PS),
    open,
  });
  return { f, open };
}

describe('the process table and the hosting app', () => {
  it('reads pid, parent and a path with spaces', () => {
    const table = parseProcessTable(PS);
    expect(table.size).toBe(14);
    expect(table.get(410)).toEqual({
      ppid: 400,
      command: '/Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper (Plugin).app/Contents/MacOS/Code Helper (Plugin)',
    });
    expect(table.get(520)).toEqual({ ppid: 510, command: '-zsh' });
  });

  it('names the outermost bundle of an executable', () => {
    expect(appBundleOf('/Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper.app/Contents/MacOS/Code Helper')).toBe(CODE);
    expect(appBundleOf('/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal')).toBe('/System/Applications/Utilities/Terminal.app');
    expect(appBundleOf('/usr/local/bin/claude')).toBeNull();
    expect(appBundleOf('node')).toBeNull();
    // A folder that merely ends in .app is not on the path of an executable inside it.
    expect(appBundleOf('/Users/me/my.app')).toBeNull();
  });

  it('walks up to the app: an editor, a terminal, the Claude app; none for a daemon', () => {
    const table = parseProcessTable(PS);
    expect(hostAppOf(430, table)).toEqual({ bundle: CODE, name: 'Visual Studio Code', depth: 2 });
    expect(hostAppOf(530, table)).toMatchObject({ name: 'Terminal', depth: 3 });
    expect(hostAppOf(620, table)).toEqual({ bundle: '/Applications/Claude.app', name: 'Claude', depth: 1 });
    expect(hostAppOf(710, table)).toBeNull();
    expect(hostAppOf(999, table)).toBeNull();
    // A loop in a broken table ends instead of spinning.
    expect(hostAppOf(2, new Map([[2, { ppid: 3, command: 'a' }], [3, { ppid: 2, command: 'b' }]]))).toBeNull();
  });

  it('knows the editors that take a folder, and the Claude app', () => {
    expect(['Visual Studio Code', 'Visual Studio Code - Insiders', 'VSCodium', 'Cursor'].every(isCodeApp)).toBe(true);
    expect(['Terminal', 'Claude', 'Xcode'].some(isCodeApp)).toBe(false);
    expect(isClaudeApp('Claude')).toBe(true);
    expect(isClaudeApp('Claudette')).toBe(false);
  });

  it('picks the deepest open folder that contains a path', () => {
    const open = ['/Users/me/dev', '/Users/me/dev/shop', '/Users/me/other'];
    expect(openFolderFor('/Users/me/dev/shop/packages/api', open)).toBe('/Users/me/dev/shop');
    expect(openFolderFor('/Users/me/dev/shop', open)).toBe('/Users/me/dev/shop');
    expect(openFolderFor('/Users/me/dev/shopping', ['/Users/me/dev/shop'])).toBeNull();
    expect(openFolderFor('/tmp/x', open)).toBeNull();
  });

  it('hands open the bundle, and a folder as an argument of its own', () => {
    expect(openArgs(CODE, null)).toEqual(['-a', CODE]);
    expect(openArgs(CODE, '/Users/me/dev/my shop')).toEqual(['-a', CODE, '/Users/me/dev/my shop']);
  });
});

describe('MacFocuser.focus', () => {
  it('VS Code: raises the window of the folder it is known to have open', async () => {
    const { f, open } = focuser({ openFolders: ['/Users/me/dev/shop'] });
    const result = await f.focus(session(430, '/Users/me/dev/shop/packages/api'));
    expect(open).toHaveBeenCalledWith(['-a', CODE, '/Users/me/dev/shop']);
    expect(result).toMatchObject({ ok: true, method: 'vscode', target: 'Visual Studio Code', message: 'Focused Visual Studio Code on shop' });
  });

  it('VS Code: the IDE lock of the session names the folder before the window list does', async () => {
    const ide = [{ pid: 410, ideName: 'Visual Studio Code', workspaceFolders: ['/Users/me/dev/shop/packages'] }] as IdeWindowRef[];
    const { f, open } = focuser({ ide, openFolders: ['/Users/me/dev/shop'] });
    await f.focus(session(430, '/Users/me/dev/shop/packages/api'));
    expect(open).toHaveBeenCalledWith(['-a', CODE, '/Users/me/dev/shop/packages']);
  });

  it('VS Code without a known folder: the app only, never a folder that would start a window', async () => {
    const { f, open } = focuser({ openFolders: ['/Users/me/other'] });
    const result = await f.focus(session(430, '/Users/me/dev/shop'));
    expect(open).toHaveBeenCalledWith(['-a', CODE]);
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/which of its windows has shop open is not known/);
  });

  it('the Claude app: comes forward, and the message says the session is picked there', async () => {
    const { f, open } = focuser();
    const result = await f.focus(session(620, '/Users/me/dev/shop'));
    expect(open).toHaveBeenCalledWith(['-a', '/Applications/Claude.app']);
    expect(result).toMatchObject({ ok: true, method: 'process-chain', target: 'Claude' });
    expect(result.message).toMatch(/pick the session there/);
  });

  it('a terminal: comes forward as an app', async () => {
    const { f, open } = focuser();
    const result = await f.focus(session(530, '/Users/me/dev/shop'));
    expect(open).toHaveBeenCalledWith(['-a', '/System/Applications/Utilities/Terminal.app']);
    expect(result.message).toMatch(/Brought Terminal forward/);
  });

  it('no app in the chain, or open failing: reported, the folder offered, nothing thrown', async () => {
    const none = focuser();
    const lost = await none.f.focus(session(710, '/Users/me/dev/shop'));
    expect(lost).toMatchObject({ ok: false, method: 'none', cwd: '/Users/me/dev/shop' });
    expect(none.open).not.toHaveBeenCalled();

    const failing = focuser({
      open: async () => {
        throw new Error('open: no such app');
      },
    });
    expect(await failing.f.focus(session(530, '/x'))).toMatchObject({ ok: false, message: 'Focusing failed: open: no such app' });
  });
});

describe('MacFocuser.focusProject', () => {
  it('raises the window of a folder VS Code has open, in the edition that owns it', async () => {
    const { f, open } = focuser({ openFolders: ['/Users/me/dev/Shop'] });
    const result = await f.focusProject({ path: '/Users/me/dev/shop', windowPid: 410 });
    expect(open).toHaveBeenCalledWith(['-a', CODE, '/Users/me/dev/Shop']);
    expect(result).toMatchObject({ ok: true, method: 'vscode', target: 'shop' });
  });

  it('asks for VS Code by name when no process is known', async () => {
    const { f, open } = focuser({ openFolders: ['/Users/me/dev/shop'] });
    await f.focusProject({ path: '/Users/me/dev/shop', windowPid: null });
    expect(open).toHaveBeenCalledWith(['-a', 'Visual Studio Code', '/Users/me/dev/shop']);
  });

  it('starts nothing for a folder that is not open: that is Open in VS Code, not a jump', async () => {
    const { f, open } = focuser({ openFolders: ['/Users/me/dev/other'] });
    const result = await f.focusProject({ path: '/Users/me/dev/shop', windowPid: null });
    expect(result).toMatchObject({ ok: false, message: 'No VS Code window on shop is open.' });
    expect(open).not.toHaveBeenCalled();
  });
});
