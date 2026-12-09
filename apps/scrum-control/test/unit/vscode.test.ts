import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ shell: { openExternal: vi.fn() } }));

const { MAC_CODE_BUNDLE_IDS, codeExeCandidates, launchVsCode, macOpenArgs, vsCodeArgs, vsCodeUrl } = await import('../../src/main/vscode.ts');

const env = {
  LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local',
  ProgramFiles: 'C:\\Program Files',
  'ProgramFiles(x86)': 'C:\\Program Files (x86)',
};

describe('codeExeCandidates', () => {
  it('lists the six installs: stable per-user, system, x86, then the same for Insiders', () => {
    expect(codeExeCandidates(env).map((p) => p.replace(/\\/g, '/'))).toEqual([
      'C:/Users/me/AppData/Local/Programs/Microsoft VS Code/Code.exe',
      'C:/Program Files/Microsoft VS Code/Code.exe',
      'C:/Program Files (x86)/Microsoft VS Code/Code.exe',
      'C:/Users/me/AppData/Local/Programs/Microsoft VS Code Insiders/Code - Insiders.exe',
      'C:/Program Files/Microsoft VS Code Insiders/Code - Insiders.exe',
      'C:/Program Files (x86)/Microsoft VS Code Insiders/Code - Insiders.exe',
    ]);
  });

  it('skips a root the environment does not name', () => {
    expect(codeExeCandidates({ ProgramFiles: 'C:\\Program Files' })).toHaveLength(2);
    expect(codeExeCandidates({})).toEqual([]);
  });
});

describe('vsCodeArgs', () => {
  it('passes a plain folder as it is', () => {
    expect(vsCodeArgs('C:\\development\\Hantsch\\claude')).toEqual(['C:\\development\\Hantsch\\claude']);
  });

  it('opens a folder inside a WSL distro through its remote URI, in either UNC form and slash style', () => {
    const want = ['--folder-uri', 'vscode-remote://wsl+Ubuntu/home/me/proj'];
    expect(vsCodeArgs('\\\\wsl.localhost\\Ubuntu\\home\\me\\proj')).toEqual(want);
    expect(vsCodeArgs('\\\\wsl$\\Ubuntu\\home\\me\\proj')).toEqual(want);
    expect(vsCodeArgs('//wsl.localhost/Ubuntu/home/me/proj')).toEqual(want);
    expect(vsCodeArgs('//wsl$/Ubuntu/home/me/proj/')).toEqual(want);
  });

  it('percent-encodes the remote path, so a space, # or % in a folder name survives', () => {
    expect(vsCodeArgs('\\\\wsl.localhost\\Ubuntu\\home\\me\\my proj#2\\100%')).toEqual([
      '--folder-uri',
      'vscode-remote://wsl+Ubuntu/home/me/my%20proj%232/100%25',
    ]);
  });

  it('opens the distro root as /', () => {
    expect(vsCodeArgs('\\\\wsl.localhost\\Debian')).toEqual(['--folder-uri', 'vscode-remote://wsl+Debian/']);
  });
});

describe('vsCodeUrl', () => {
  it('turns a Windows folder into a vscode://file link with forward slashes', () => {
    expect(vsCodeUrl('C:\\development\\Hantsch\\claude')).toBe('vscode://file/C:/development/Hantsch/claude');
  });

  it('encodes what a URL cannot carry, and nothing else', () => {
    expect(vsCodeUrl('C:\\My Projects\\a#b\\100%')).toBe('vscode://file/C:/My%20Projects/a%23b/100%25');
  });

  it('points a WSL folder at the remote handler', () => {
    expect(vsCodeUrl('\\\\wsl.localhost\\Ubuntu\\home\\me\\my proj')).toBe(
      'vscode://vscode-remote/wsl+Ubuntu/home/me/my%20proj',
    );
  });
});

describe('launchVsCode', () => {
  const folder = mkdtempSync(join(tmpdir(), 'vscode-launch-'));
  const exe = codeExeCandidates(env)[1]!;

  it('starts the first existing Code.exe with the folder, and nothing else', async () => {
    const start = vi.fn(async () => undefined);
    const openExternal = vi.fn(async () => undefined);
    const result = await launchVsCode(folder, {
      env,
      exists: (p) => p === exe || p === codeExeCandidates(env)[4],
      start,
      openExternal,
    });
    expect(result.ok).toBe(true);
    expect(start).toHaveBeenCalledWith(exe, [folder]);
    expect(openExternal).not.toHaveBeenCalled();
    rmSync(folder, { recursive: true, force: true });
  });

  it('falls back to the vscode:// link when no Code.exe exists or it cannot be started', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vscode-launch-'));
    const openExternal = vi.fn(async () => undefined);
    const none = await launchVsCode(dir, { env, exists: () => false, start: vi.fn(), openExternal });
    expect(none.ok).toBe(true);
    expect(openExternal).toHaveBeenCalledWith(vsCodeUrl(dir));

    const failing = vi.fn(async () => {
      throw new Error('spawn EACCES');
    });
    const again = await launchVsCode(dir, { env, exists: () => true, start: failing, openExternal });
    expect(again.ok).toBe(true);
    expect(failing).toHaveBeenCalledTimes(1);
    expect(openExternal).toHaveBeenCalledTimes(2);
    rmSync(dir, { recursive: true, force: true });
  });

  it('reports a failure of both ways instead of throwing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vscode-launch-'));
    const result = await launchVsCode(dir, {
      env,
      exists: () => false,
      openExternal: async () => {
        throw new Error('no handler');
      },
    });
    expect(result).toEqual({ ok: false, message: 'VS Code could not be started: no handler' });
    rmSync(dir, { recursive: true, force: true });
  });

  it('macOS: asks the system for VS Code by bundle id, the next edition when one is missing, then the link', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vscode-launch-'));
    expect(macOpenArgs('com.microsoft.VSCode', '/Users/me/my shop')).toEqual(['-b', 'com.microsoft.VSCode', '/Users/me/my shop']);

    const first = vi.fn(async () => undefined);
    const start = vi.fn();
    expect(await launchVsCode(dir, { platform: 'darwin', open: first, start })).toEqual({ ok: true, message: `Opened ${dir} in VS Code.` });
    expect(first.mock.calls).toEqual([[['-b', 'com.microsoft.VSCode', dir]]]);
    // No Windows path is tried on macOS.
    expect(start).not.toHaveBeenCalled();

    const insidersOnly = vi.fn(async (args: string[]) => {
      if (args[1] !== 'com.microsoft.VSCodeInsiders') throw new Error('Unable to find application');
    });
    expect((await launchVsCode(dir, { platform: 'darwin', open: insidersOnly })).ok).toBe(true);
    expect(insidersOnly.mock.calls.map(([args]) => args[1])).toEqual(['com.microsoft.VSCode', 'com.microsoft.VSCodeInsiders']);

    const none = vi.fn(async () => {
      throw new Error('Unable to find application');
    });
    const openExternal = vi.fn(async () => undefined);
    const viaLink = await launchVsCode(dir, { platform: 'darwin', open: none, openExternal });
    expect(none).toHaveBeenCalledTimes(MAC_CODE_BUNDLE_IDS.length);
    expect(openExternal).toHaveBeenCalledTimes(1);
    expect(viaLink).toEqual({ ok: true, message: `Asked macOS to open ${dir} in VS Code.` });
    rmSync(dir, { recursive: true, force: true });
  });

  it('starts nothing for a folder that does not exist or is a file', async () => {
    const start = vi.fn();
    const openExternal = vi.fn();
    const missing = await launchVsCode(join(folder, 'nope'), { env, exists: () => true, start, openExternal });
    expect(missing.ok).toBe(false);
    expect(start).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
  });
});
