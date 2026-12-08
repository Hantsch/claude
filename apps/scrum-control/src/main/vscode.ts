/**
 * Starting VS Code on a project folder. The one file in `src/main` that spawns it, and without a
 * shell: the folder is an argument, never part of a command line. The path and argument logic is
 * pure so it can be tested without Windows.
 */

import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { shell } from 'electron';
import type { ProjectActionResult } from '../shared/ipc.ts';

const STABLE = { dir: 'Microsoft VS Code', exe: 'Code.exe' };
const INSIDERS = { dir: 'Microsoft VS Code Insiders', exe: 'Code - Insiders.exe' };

/** Where `Code.exe` lives on Windows, in the order they are tried: per-user, then system installs; stable before Insiders. */
export function codeExeCandidates(env: Readonly<Record<string, string | undefined>>): string[] {
  const roots = [
    env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'Programs') : null,
    env.ProgramFiles ?? null,
    env['ProgramFiles(x86)'] ?? null,
  ].filter((root): root is string => root !== null && root !== '');
  const out: string[] = [];
  for (const edition of [STABLE, INSIDERS]) {
    for (const root of roots) out.push(join(root, edition.dir, edition.exe));
  }
  return out;
}

/** `\\wsl.localhost\<distro>\<path>` or `\\wsl$\<distro>\<path>`, in either slash style. */
const WSL_UNC = /^[\\/]{2}wsl(?:\.localhost|\$)[\\/]+([^\\/]+)(?:[\\/]+(.*))?$/i;

function wslParts(folderPath: string): { distro: string; path: string } | null {
  const match = WSL_UNC.exec(folderPath);
  if (!match) return null;
  const rest = (match[2] ?? '').split(/[\\/]+/).filter((part) => part !== '');
  return { distro: match[1]!, path: `/${rest.join('/')}` };
}

/**
 * Arguments for `Code.exe`: the plain folder, or a remote URI for a folder inside a WSL distro.
 * The URI's path is percent-encoded: VS Code parses it as a URI, where `#`, `?` or `%` in a folder
 * name would otherwise end or garble the path.
 */
export function vsCodeArgs(folderPath: string): string[] {
  const wsl = wslParts(folderPath);
  if (!wsl) return [folderPath];
  return ['--folder-uri', `vscode-remote://wsl+${encodeURIComponent(wsl.distro)}${encodePath(wsl.path)}`];
}

/** The `vscode://` link used when no `Code.exe` is found; the handler registered by VS Code opens it. */
export function vsCodeUrl(folderPath: string): string {
  const wsl = wslParts(folderPath);
  if (wsl) {
    return `vscode://vscode-remote/wsl+${encodeURIComponent(wsl.distro)}${encodePath(wsl.path)}`;
  }
  const slashed = folderPath.replace(/\\/g, '/');
  // `C:/x` stays `/C:/x`: the file URL's path always starts with a slash.
  const absolute = slashed.startsWith('/') ? slashed : `/${slashed}`;
  return `vscode://file${encodePath(absolute)}`;
}

function encodePath(path: string): string {
  return path
    .split('/')
    .map((segment, index) => (index === 1 && /^[a-zA-Z]:$/.test(segment) ? segment : encodeURIComponent(segment)))
    .join('/');
}

export interface VsCodeDeps {
  env?: Readonly<Record<string, string | undefined>>;
  exists?: (path: string) => boolean;
  isDirectory?: (path: string) => boolean;
  /** Starts a detached process; rejects when it cannot be started. */
  start?: (exe: string, args: string[]) => Promise<void>;
  openExternal?: (url: string) => Promise<void>;
}

function startDetached(exe: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const child = spawn(exe, args, { detached: true, stdio: 'ignore' });
      child.once('error', reject);
      child.once('spawn', () => {
        child.unref();
        resolve();
      });
    } catch (error) {
      reject(error);
    }
  });
}

function isDirectorySync(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Starts VS Code on the folder. Never throws; the result says what happened. */
export async function launchVsCode(folderPath: string, deps: VsCodeDeps = {}): Promise<ProjectActionResult> {
  const isDirectory = deps.isDirectory ?? isDirectorySync;
  if (!isDirectory(folderPath)) return { ok: false, message: `${folderPath} is not a folder.` };

  const exists = deps.exists ?? existsSync;
  const start = deps.start ?? startDetached;
  const exe = codeExeCandidates(deps.env ?? process.env).find((candidate) => exists(candidate));
  if (exe) {
    try {
      await start(exe, vsCodeArgs(folderPath));
      return { ok: true, message: `Started VS Code on ${folderPath}.` };
    } catch {
      // Fall through to the URL: the handler VS Code registered may still work.
    }
  }

  try {
    await (deps.openExternal ?? ((url: string) => shell.openExternal(url)))(vsCodeUrl(folderPath));
    return { ok: true, message: `Asked Windows to open ${folderPath} in VS Code.` };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `VS Code could not be started: ${reason}` };
  }
}
