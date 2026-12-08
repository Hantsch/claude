/**
 * The architectural rules from §3, enforced rather than asserted in a comment:
 *
 *  - **`core/` never imports Electron.** This is what makes the state machine testable with
 *    plain Node and fixture files, and it is the rule that quietly rots first.
 *  - **The renderer never reaches the filesystem.** It receives finished view models over
 *    IPC; the preload is the entire surface.
 *  - **N1: no network.** No HTTP server, no client, no socket, anywhere.
 *  - **N2: nothing under `core/` opens a file for writing.**
 *
 * Story 005 renegotiated N1 and N2 for exactly ONE file — the opt-in model-window source — and
 * that exception is paid for by its own rule further down this file, which pins what it may do.
 * The inbox added the one write into a project, a card's answer; `main/cards.ts` is the only
 * file that makes it, under a rule of its own below.
 * The self-update (on by default, off in Settings) is the other network exception; it goes through
 * `electron-updater`, which only `main/updater.ts` may import, under a rule of its own below.
 * The one program the app starts is VS Code, on a project folder, from `main/vscode.ts` only,
 * without a shell, under a rule of its own below. A project is named by its key, never by a path.
 */

import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = new URL('../../src/', import.meta.url).pathname.replace(/^\/([a-zA-Z]:)/, '$1');

async function sourceFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await sourceFiles(full)));
    else if (['.ts', '.tsx'].includes(extname(entry.name))) out.push(full);
  }
  return out;
}

/** Source with comments removed, so a rule cannot be "broken" by a comment mentioning it. */
async function code(file: string): Promise<string> {
  const text = await readFile(file, 'utf8');
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/**
 * Any way a module can be pulled in: static import, `require`, and dynamic `import()`.
 * Built as a function so every rule below covers all three forms rather than one of them.
 */
function importsAny(specifiers: string, options: { subpaths?: boolean } = {}): RegExp {
  const tail = options.subpaths ? `(?:/[^'"]*)?` : '';
  const target = `['"](?:${specifiers})${tail}['"]`;
  return new RegExp(`\\bfrom\\s+${target}|\\brequire\\s*\\(\\s*${target}|\\bimport\\s*\\(\\s*${target}`);
}

const ELECTRON = 'electron';
const NODE_BUILTINS = 'node:[a-z_]+|fs|fs/promises|path|os|child_process|crypto|net|http|https|zlib|worker_threads';
const NETWORK_MODULES =
  'node:(?:http|https|http2|net|dgram|tls)|http|https|http2|net|dgram|tls|axios|undici|node-fetch|ws|socket\\.io|socket\\.io-client';

/**
 * The one file allowlisted out of N1 (`fetch(`) and N2 (the cache write): story 005's
 * model-window source. A path, not a prefix — `core/context/` as a whole stays under both rules.
 */
const WINDOW_SOURCE = join('core', 'context', 'windowSource.ts');
const NETWORK_FS_ALLOWLIST = [WINDOW_SOURCE];

/** The only file that writes into a project: a card's answer (CONCEPT §11). */
const CARDS = join('main', 'cards.ts');

/** Every fs call that creates, changes or removes something. */
const FS_WRITE =
  /\b(writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|mkdir|mkdirSync|mkdtemp|rm|rmSync|rmdir|unlink|unlinkSync|rename|renameSync|utimes|truncate|copyFile|copyFileSync|cp|chmod|chown|symlink|link)\s*\(/;

/** The only file in `src/main` that starts a program: VS Code, on a project folder. */
const VSCODE = join('main', 'vscode.ts');

/** The only file that may import `electron-updater` — the self-update's network exception. */
const UPDATER = join('main', 'updater.ts');

/** N1's inline forms, split so the allowlist can forgive `fetch(` and nothing else. */
const INLINE_FETCH = /\bfetch\s*\(/;
const INLINE_OTHER_NETWORK = /\bnew\s+WebSocket\b|\bnew\s+EventSource\b|\bXMLHttpRequest\b|sendBeacon\s*\(/;

describe('architecture boundaries', () => {
  it('core/ never imports Electron, in any import form', async () => {
    const rule = importsAny(ELECTRON, { subpaths: true });
    const offenders: string[] = [];
    for (const file of await sourceFiles(join(SRC, 'core'))) {
      if (rule.test(await code(file))) offenders.push(relative(SRC, file));
    }
    expect(offenders).toEqual([]);
  });

  it('core/ never opens a file for writing', async () => {
    const write =
      /\b(writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|mkdir|mkdtemp|rm|rmdir|unlink|rename|utimes|truncate|copyFile|cp|chmod|chown|symlink|link)\s*\(/;
    // `open(path, 'r')` is the only mode allowed; w/a/r+ would be a write handle, and a
    // handle or stream that is written to is just as much a write.
    const writeHandle = /\bopen\s*\([^)]*['"](?:w\+?|a\+?|r\+)['"]|\b(?:handle|file|stream|fd)\.write\s*\(/i;
    const offenders: string[] = [];
    for (const file of await sourceFiles(join(SRC, 'core'))) {
      // The allowlisted writer (005 D3) — pinned by its own rule below.
      if (NETWORK_FS_ALLOWLIST.includes(relative(SRC, file))) continue;
      const body = await code(file);
      if (write.test(body) || writeHandle.test(body)) offenders.push(relative(SRC, file));
    }
    expect(offenders).toEqual([]);
  });

  it('the renderer never touches node builtins or Electron directly', async () => {
    const rule = importsAny(`${NODE_BUILTINS}|${ELECTRON}`, { subpaths: true });
    const offenders: string[] = [];
    for (const file of await sourceFiles(join(SRC, 'renderer'))) {
      const body = await code(file);
      if (rule.test(body) || /\brequire\s*\(/.test(body) || /\bprocess\.(env|cwd)\b/.test(body)) {
        offenders.push(relative(SRC, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('nothing anywhere opens a network connection or a listening socket (N1)', async () => {
    const rule = importsAny(NETWORK_MODULES);
    const offenders: string[] = [];
    for (const file of await sourceFiles(SRC)) {
      const rel = relative(SRC, file);
      const body = await code(file);
      // Only `fetch(`, and only in the allowlisted file (005 D3); every other
      // inline form, and every network module import, still applies to them too.
      const inline =
        INLINE_OTHER_NETWORK.test(body) || (INLINE_FETCH.test(body) && !NETWORK_FS_ALLOWLIST.includes(rel));
      if (rule.test(body) || inline) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });

  it('the one allowlisted network+writing module stays inside its exception (005 D3)', async () => {
    const body = await code(join(SRC, WINDOW_SOURCE));

    // 1. The global `fetch` and nothing else: no network module in any import form, and
    //    exactly one call site, against the one URL the story named.
    expect(importsAny(NETWORK_MODULES).test(body)).toBe(false);
    expect(INLINE_FETCH.test(body)).toBe(true);
    expect(body.match(/\bfetch\s*\(/g) ?? []).toHaveLength(1);
    expect(body).toMatch(/fetch\(MODEL_WINDOWS_URL,/);
    expect(body).toMatch(
      /MODEL_WINDOWS_URL =\s*'https:\/\/raw\.githubusercontent\.com\/BerriAI\/litellm\/main\/model_prices_and_context_window\.json'/,
    );
    // And it cannot hang: the request is bounded by an abort.
    expect(body).toMatch(/new AbortController\(\)/);
    expect(body).toMatch(/signal: controller\.signal/);

    // 2. It writes exactly one path, and that path is rooted in the caller-supplied data
    //    dir. No Claude-Code-owned location is even nameable here — read-only stays absolute.
    expect(body).not.toMatch(/claudeDir|claudeHome|claudeRoot|\.claude\b/i);
    expect(body).toMatch(/this\.file = join\(dataDir, MODEL_WINDOWS_FILE\)/);
    expect(body.match(/writeFileSync\s*\(/g) ?? []).toHaveLength(1);
    expect(body.match(/renameSync\s*\(/g) ?? []).toHaveLength(1);
    expect(body.match(/mkdirSync\s*\(/g) ?? []).toHaveLength(1);
    expect(body).toMatch(/writeFileSync\(temp,/);
    expect(body).toMatch(/renameSync\(temp, this\.file\)/);
    expect(body).toMatch(/mkdirSync\(dirname\(this\.file\)/);
    // No other filesystem verb: no delete, no chmod, no second file.
    expect(body).not.toMatch(/\b(rm|rmdir|unlink|chmod|chown|symlink|copyFile|appendFileSync|createWriteStream)\s*\(/);
  });

  it('three files outside core/ write to disk, and only main/cards.ts writes into a project', async () => {
    const writers: string[] = [];
    for (const file of await sourceFiles(SRC)) {
      const rel = relative(SRC, file);
      if (rel.startsWith(`core${sep}`)) continue;
      if (FS_WRITE.test(await code(file))) writers.push(rel);
    }
    // The app's own data dir (settings, the main window's bounds, the snoozed cards; the
    // updater's version note), all through `atomicJson.ts`, and the card answer. A fourth writer has to be argued for here.
    expect(writers.sort()).toEqual([join('main', 'atomicJson.ts'), CARDS, UPDATER].sort());
  });

  it('main/cards.ts writes one card file inside the project, after re-reading it (CONCEPT §11)', async () => {
    const body = await code(join(SRC, CARDS));

    // 1. Exactly one write, to the file the target resolved to, and no other fs verb: nothing
    //    is created, moved or deleted in a project.
    expect(body.match(/\bwriteFile\s*\(/g) ?? []).toHaveLength(1);
    expect(body).toMatch(/await writeFile\(file, next, 'utf8'\)/);
    expect(body.replace(/\bwriteFile\s*\(/g, '')).not.toMatch(FS_WRITE);

    // 2. That file is a card inside the project root: named `A<NNN>….md`, and resolved through
    //    the one function that refuses a path leaving the root.
    expect(body).toMatch(/const file = cardFile\(target\);/);
    expect(body).toMatch(/CARD_FILE\.test\(basename\(target\.cardPath\)\) \? insideProject\(target\.projectPath, target\.cardPath\) : null/);
    expect(body).toMatch(/back\.startsWith\('\.\.'\)/);

    // 3. It reads the file again before it writes, and the text comes from the parser's own
    //    transform: the app does not know the card format a second time.
    expect(body.indexOf('await readFile(file')).toBeGreaterThan(-1);
    expect(body.indexOf('await readFile(file')).toBeLessThan(body.indexOf('await writeFile(file'));
    expect(body).toMatch(/withCardAnswer\(text, lines\)/);
    expect(body).toMatch(/withoutCardAnswer\(text\)/);

    // 4. Plain Node: no Electron, no shell, no network, no Claude Code location.
    expect(importsAny(`${ELECTRON}|node:child_process|child_process`, { subpaths: true }).test(body)).toBe(false);
    expect(importsAny(NETWORK_MODULES).test(body)).toBe(false);
    expect(INLINE_FETCH.test(body)).toBe(false);
    expect(body).not.toMatch(/claudeDir|claudeHome|claudeRoot|\.claude\b/i);
  });

  it('the renderer names a card by project and id, never by a path', async () => {
    const body = await code(join(SRC, 'main', 'ipc.ts'));
    // Every card handler resolves through `cardOf`/`evidenceOf`, which read our own project lists.
    for (const channel of ['answerCard', 'reopenCard', 'discussCard', 'setCardLater']) {
      expect(body).toMatch(new RegExp(`IPC\\.${channel},[^)]*\\)[^{]*=>\\s*\\{\\s*const found = cardOf\\(key, id\\)`));
    }
    for (const channel of ['getCardEvidence', 'openCardEvidence']) {
      expect(body).toMatch(new RegExp(`IPC\\.${channel},[^)]*\\)[^{]*=>\\s*\\{\\s*const evidence = evidenceOf\\(key, id, index\\)`));
    }
    expect(body).toMatch(/deps\.projects\.getProject\(key\)/);
  });

  it('every handler that takes a project key resolves it through the one lookup; none takes a path', async () => {
    const body = await code(join(SRC, 'main', 'ipc.ts'));

    // 1. The lookup exists once: the active projects first, then the repository.
    expect(body.match(/const projectOf = /g) ?? []).toHaveLength(1);
    expect(body).toMatch(/deps\.projects\.getProject\(key\)[\s\S]*deps\.repository\.getProject\(key\)/);
    // ...and nothing else reads a project list: the two calls above are the only ones.
    expect(body.match(/deps\.projects\.getProject\(/g) ?? []).toHaveLength(1);
    expect(body.match(/deps\.repository\.getProject\(/g) ?? []).toHaveLength(1);

    // 2. Each handler named by a key starts from it.
    for (const channel of ['getProjectDetail', 'focusProject', 'openInVsCode', 'openProjectFolder']) {
      expect(body, channel).toMatch(new RegExp(`IPC\\.${channel},[^)]*\\)[^{]*=>\\s*\\{\\s*const project = projectOf\\(key\\)`));
    }

    // 3. Every handler parameter of a renderer call is `unknown`/an id, and none is called a
    //    path: the only path that crosses is the one `pickFolder` returns, and it takes none.
    expect(body).not.toMatch(/ipcMain\.handle\([^)]*\b(path|dir|folder|file|cwd)\w*\s*[:,)]/i);
    expect(body).toMatch(/ipcMain\.handle\(IPC\.pickFolder, async \(\)/);
    // What the handlers open comes from `projectOf` or from the card's own record.
    expect(body).toMatch(/shell\.openPath\(project\.path\)/);
    expect(body).toMatch(/launchVsCode\(project\.path\)/);
    expect(body).toMatch(/launchVsCode\(found\.target\.projectPath\)/);
    expect(body).toMatch(/deps\.repository\.describe\(project\.path\)/);
  });

  it('only main/vscode.ts starts a program, with spawn and without a shell', async () => {
    const spawners: string[] = [];
    const processModule = importsAny('node:child_process|child_process', { subpaths: true });
    for (const file of await sourceFiles(SRC)) {
      const rel = relative(SRC, file);
      if (rel.startsWith(`renderer${sep}`)) continue;
      if (processModule.test(await code(file))) spawners.push(rel);
    }
    // Besides VS Code, only the session focusing in `main/focus/` and the WSL probes of `core/`
    // run programs; none of them is a way to start VS Code.
    expect(spawners).toContain(VSCODE);
    expect(spawners.filter((rel) => rel.startsWith(`main${sep}`) && !rel.startsWith(`main${sep}focus${sep}`))).toEqual([VSCODE]);

    const body = await code(join(SRC, VSCODE));
    expect(body.match(/\bspawn\(/g) ?? []).toHaveLength(1);
    expect(body).toMatch(/spawn\(exe, args, \{ detached: true, stdio: 'ignore' \}\)/);
    expect(body).toMatch(/\.unref\(\)/);
    expect(body).not.toMatch(/(?<![.\w])(exec|execSync|execFile|execFileSync|spawnSync|fork)\s*\(/);
    expect(body).not.toMatch(/shell:\s*true/);
    expect(body).not.toMatch(/\bcmd(\.exe)?\b|powershell/i);
    // The only import from child_process is `spawn`.
    expect(body).toMatch(/import \{ spawn \} from 'node:child_process'/);
  });

  it('only main/updater.ts imports electron-updater, and it never downloads on its own', async () => {
    const rule = importsAny('electron-updater|builder-util-runtime', { subpaths: true });
    const offenders: string[] = [];
    for (const file of await sourceFiles(SRC)) {
      if (relative(SRC, file) === UPDATER) continue;
      if (rule.test(await code(file))) offenders.push(relative(SRC, file));
    }
    expect(offenders).toEqual([]);

    const body = await code(join(SRC, UPDATER));
    expect(rule.test(body)).toBe(true);
    // The service decides when a download happens; the library must not start one by itself.
    expect(body).toMatch(/\.autoDownload = false/);
    expect(body).not.toMatch(/\.autoDownload = true/);
    // Only a packaged Windows build gets an updater: a dev run can request nothing.
    expect(body).toMatch(/if \(!app\.isPackaged \|\| process\.platform !== 'win32'\) return null;/);
    // No network of its own beside the library.
    expect(importsAny(NETWORK_MODULES).test(body)).toBe(false);
    expect(INLINE_FETCH.test(body)).toBe(false);
  });

  it('the one renderer window is locked down (contextIsolation, no nodeIntegration)', async () => {
    // Comment-stripped: a rule that a comment can satisfy is not a rule.
    const body = await code(join(SRC, 'main', 'windows.ts'));
    expect(body).toMatch(/contextIsolation:\s*true/);
    expect(body).toMatch(/nodeIntegration:\s*false/);
    expect(body).toMatch(/webviewTag:\s*false/);
    // No second window may opt back in.
    expect(body).not.toMatch(/contextIsolation:\s*false/);
    expect(body).not.toMatch(/nodeIntegration:\s*true/);
    expect(body).not.toMatch(/webviewTag:\s*true/);
    // Exactly one place builds web preferences, so the assertions above cover every window.
    expect(body.match(/new BrowserWindow\(/g) ?? []).toHaveLength(
      (body.match(/webPreferences:\s*this\.webPreferences\(\)/g) ?? []).length,
    );
  });

  it('the preload exposes a fixed method list, not a channel passthrough', async () => {
    const body = await code(join(SRC, 'main', 'preload.ts'));
    expect(body).toMatch(/contextBridge\.exposeInMainWorld/);
    // Exposing the module itself would hand the renderer arbitrary channels.
    expect(body).not.toMatch(/exposeInMainWorld\([^,]+,\s*(ipcRenderer|require)/);
    // Every channel must be a constant from the IPC contract or a `cc:` literal. The one
    // allowed variable is the parameter of the file-local `subscribe` helper, which is not
    // part of the exposed object — asserted separately below.
    expect(body).not.toMatch(/ipcRenderer\.(?:invoke|send|on|off)\s*\(\s*(?!IPC\.|['"]cc:|channel\b)/);
    expect(body).not.toMatch(/^\s*subscribe:/m);
  });

  it('the ide lock parser reads only pid, workspaceFolders and ideName', async () => {
    const body = await code(join(SRC, 'core', 'adapters', 'claude', 'ide.ts'));
    // `authToken` must not appear in code at all — not read, not deleted, not logged.
    expect(body).not.toMatch(/authToken/);
    // And no spread of the parsed object, which would carry unknown fields through.
    expect(body).not.toMatch(/\.\.\.raw/);
  });
});
