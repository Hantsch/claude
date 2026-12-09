/**
 * Jump to a session or a project on macOS.
 *
 * macOS lets an app list or raise another app's windows only with the Accessibility or the
 * Screen Recording permission, and this app asks for neither. So no window is enumerated here.
 * Instead:
 *
 *  1. **The app that hosts the session** is found by walking the session's parent chain in the
 *     process table (`/bin/ps`, one call): the first process whose executable lies inside an
 *     application bundle names the app - VS Code, Terminal, iTerm, or the Claude desktop app,
 *     whose local sessions are processes of `Claude.app`.
 *  2. **That app is brought forward** with `/usr/bin/open -a <bundle>`. `open` needs no
 *     permission and shows no prompt.
 *  3. **VS Code gets the folder too** (`open -a <bundle> <folder>`), which makes it raise the
 *     window that has the folder open - but only for a folder VS Code is known to have open
 *     (its own window list, or the IDE lock of the session). A folder it has not open would
 *     start a new window, which a jump must never do.
 *
 * What this cannot do, and says so in its message: pick one terminal tab, or one session inside
 * the Claude app. The app comes forward; the session is chosen there.
 *
 * Both programs are started without a shell, by absolute path, with the bundle and the folder as
 * arguments of their own.
 */

import { execFile } from 'node:child_process';
import { matchIdeWindow } from '../../core/adapters/claude/ide.ts';
import { isPathInside, normalizePathKey } from '../../core/adapters/claude/paths.ts';
import type { IdeWindowRef, SessionView } from '../../core/model/types.ts';
import type { FocusResult } from '../../shared/ipc.ts';
import type { Focuser } from './focuser.ts';

const PS = '/bin/ps';
const OPEN = '/usr/bin/open';

/** How far up the parent chain an app is looked for: shell, login, helper, app is four. */
const MAX_HOPS = 12;

/** One row of the process table. */
export interface MacProcess {
  ppid: number;
  /** The executable, with its path. */
  command: string;
}

/** The application a process belongs to. */
export interface MacApp {
  /** The outermost bundle: `/Applications/Visual Studio Code.app`. */
  bundle: string;
  /** Its name without `.app`: `Visual Studio Code`. */
  name: string;
  /** Parent hops from the session's process to a process of this app. */
  depth: number;
}

/**
 * `ps -axo pid=,ppid=,comm=`: two numbers, then the executable path, which may hold spaces and
 * runs to the end of the line.
 */
export function parseProcessTable(stdout: string): Map<number, MacProcess> {
  const table = new Map<number, MacProcess>();
  for (const line of stdout.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
    if (!match) continue;
    table.set(Number(match[1]), { ppid: Number(match[2]), command: match[3]! });
  }
  return table;
}

/**
 * The outermost application bundle of an executable path, or null when it is in none. A helper
 * (`.../Visual Studio Code.app/Contents/Frameworks/Code Helper.app/Contents/MacOS/Code Helper`)
 * belongs to the app around it, so the first `.app` on the path is the one.
 */
export function appBundleOf(command: string): string | null {
  const match = /^(\/.*?\.app)\//.exec(command);
  return match ? match[1]! : null;
}

function bundleName(bundle: string): string {
  return (bundle.split('/').pop() ?? bundle).replace(/\.app$/, '');
}

/** The app that hosts `pid`: the process itself or the nearest ancestor inside a bundle. */
export function hostAppOf(pid: number, table: ReadonlyMap<number, MacProcess>): MacApp | null {
  let current = pid;
  const seen = new Set<number>();
  for (let depth = 0; depth <= MAX_HOPS; depth += 1) {
    const row = table.get(current);
    if (!row || seen.has(current)) return null;
    seen.add(current);
    const bundle = appBundleOf(row.command);
    if (bundle !== null) return { bundle, name: bundleName(bundle), depth };
    if (row.ppid <= 1) return null;
    current = row.ppid;
  }
  return null;
}

/** VS Code and the editors built on it: the ones that raise a window when handed its folder. */
export function isCodeApp(name: string): boolean {
  return /^(Visual Studio Code( - Insiders)?|Code( - Insiders)?|VSCodium|Cursor|Windsurf)$/i.test(name);
}

/** The Claude desktop app. */
export function isClaudeApp(name: string): boolean {
  return /^Claude( Nest)?$/i.test(name);
}

/** The open folder that contains `path`: the deepest one, null when none does. */
export function openFolderFor(path: string, folders: readonly string[]): string | null {
  let best: string | null = null;
  for (const folder of folders) {
    if (!isPathInside(path, folder)) continue;
    if (best === null || normalizePathKey(folder).length > normalizePathKey(best).length) best = folder;
  }
  return best;
}

/** `open` arguments: the app by its bundle, and a folder for it when there is one. */
export function openArgs(bundle: string, folder: string | null): string[] {
  return folder === null ? ['-a', bundle] : ['-a', bundle, folder];
}

export interface MacFocuserDeps {
  ideWindows: () => IdeWindowRef[];
  /** The folders VS Code has open (its own window list). */
  openFolders: () => string[];
  /** The process table. Defaults to `/bin/ps`; tests inject one. */
  processes?: () => Promise<Map<number, MacProcess>>;
  /** Runs `open`; rejects when it fails. Defaults to `/usr/bin/open`; tests inject a recorder. */
  open?: (args: string[]) => Promise<void>;
}

function readProcesses(): Promise<Map<number, MacProcess>> {
  return new Promise((resolve) => {
    execFile(PS, ['-axo', 'pid=,ppid=,comm='], { timeout: 5_000, maxBuffer: 4 * 1024 * 1024 }, (_error, stdout) =>
      resolve(parseProcessTable(stdout ?? '')),
    );
  });
}

function runOpen(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(OPEN, args, { timeout: 10_000 }, (error) => (error ? reject(error) : resolve()));
  });
}

export class MacFocuser implements Focuser {
  private readonly deps: MacFocuserDeps;

  constructor(deps: MacFocuserDeps) {
    this.deps = deps;
  }

  backendName(): string {
    return 'macOS: the hosting app, by process chain and open(1)';
  }

  /** Brings the app that hosts the session forward. Never throws. */
  async focus(session: SessionView): Promise<FocusResult> {
    const fail = (message: string): FocusResult => ({
      ok: false,
      method: 'none',
      flashed: false,
      target: null,
      message,
      cwd: session.cwd,
    });
    try {
      const table = await (this.deps.processes ?? readProcesses)();
      const app = hostAppOf(session.pid, table);
      if (app === null) {
        return fail('No app could be found for this session. Its working directory is available for copying instead.');
      }
      const open = this.deps.open ?? runOpen;

      if (isCodeApp(app.name)) {
        // The folder only when VS Code is known to have it open: the IDE lock of the session,
        // or the deepest folder of its own window list that contains the session's.
        const ide = matchIdeWindow(session.cwd, this.deps.ideWindows());
        const folder = ide?.folder ?? openFolderFor(session.cwd, this.deps.openFolders());
        await open(openArgs(app.bundle, folder));
        return {
          ok: true,
          method: 'vscode',
          flashed: false,
          target: app.name,
          message:
            folder === null
              ? `Brought ${app.name} forward - which of its windows has ${folderName(session.cwd)} open is not known, so pick it there`
              : `Focused ${app.name} on ${folderName(folder)}`,
          cwd: session.cwd,
        };
      }

      await open(openArgs(app.bundle, null));
      return {
        ok: true,
        method: 'process-chain',
        flashed: false,
        target: app.name,
        message: isClaudeApp(app.name)
          ? `Brought ${app.name} forward - pick the session there: one session of the Claude app cannot be addressed from outside`
          : `Brought ${app.name} forward - a single tab or window of it cannot be addressed`,
        cwd: session.cwd,
      };
    } catch (error) {
      return fail(`Focusing failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Brings the project's VS Code window forward. Only for a folder VS Code has open: anything
   * else would start a window, which is "Open in VS Code" (`vscode.ts`), not a jump.
   */
  async focusProject(project: { path: string; windowPid: number | null }): Promise<FocusResult> {
    const name = folderName(project.path);
    const fail = (message: string): FocusResult => ({
      ok: false,
      method: 'none',
      flashed: false,
      target: null,
      message,
      cwd: project.path,
    });
    try {
      const key = normalizePathKey(project.path);
      const folder = this.deps.openFolders().find((open) => normalizePathKey(open) === key) ?? null;
      if (folder === null) return fail(`No VS Code window on ${name} is open.`);
      // The process that owns the window names the edition (VS Code, Insiders, a fork).
      const table = project.windowPid === null ? null : await (this.deps.processes ?? readProcesses)();
      const owner = table === null || project.windowPid === null ? null : hostAppOf(project.windowPid, table);
      const bundle = owner !== null && isCodeApp(owner.name) ? owner.bundle : 'Visual Studio Code';
      await (this.deps.open ?? runOpen)(openArgs(bundle, folder));
      return {
        ok: true,
        method: 'vscode',
        flashed: false,
        target: name,
        message: `Focused VS Code on ${name}`,
        cwd: project.path,
      };
    } catch (error) {
      return fail(`Focusing failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

function folderName(folder: string): string {
  const parts = folder.replace(/\/+$/, '').split('/').filter(Boolean);
  return parts[parts.length - 1] ?? folder;
}
