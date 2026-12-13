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
 * On macOS the self-update installs itself (CONCEPT §9): `main/macInstall.ts` unpacks the
 * verified download with `ditto` and starts the one fixed script that swaps the app's own bundle
 * after it has quit, under a rule of its own below. It never touches a project.
 * The cleanup (CONCEPT §14) is the second and last thing the app changes in a project: on the
 * owner's request it moves history to the bin, from `main/cleanup.ts` only, under a rule of its
 * own below. The prototype viewer (CONCEPT §13) reads a project's prototype pages for a sandboxed
 * frame; its rule below pins that it can read nothing else and reach no network.
 * The bridge to the court (CONCEPT §15) is the third network exception: `main/bridge.ts` alone sends
 * the owner's chosen projects' state to the one configured address, under a rule of its own below.
 * It also fetches the ideas the King released and hands each to `main/intake.ts`, the app's second
 * writer into a project: a new file in the intake folder, nothing changed, nothing removed.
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

/** The only file that creates a file in a project besides a card's answer: an idea the court released, into the intake (CONCEPT §15). */
const INTAKE = join('main', 'intake.ts');

/** The only file that removes anything in a project: history, into the bin (CONCEPT §14). */
const CLEANUP = join('main', 'cleanup.ts');

/** The only file that talks to the court of the owner's kingdom: the app's third outbound request (CONCEPT §15). */
const BRIDGE = join('main', 'bridge.ts');

/** The files that may call `fetch(` (N1): the model-window source and the bridge, each under a rule of its own. */
const FETCH_ALLOWED = [WINDOW_SOURCE, BRIDGE];

/** The only file in `src/main` that starts a program for the owner: VS Code, on a project folder. */
const VSCODE = join('main', 'vscode.ts');

/** macOS: the only file that replaces the app with its update (CONCEPT §9). */
const MAC_INSTALL = join('main', 'macInstall.ts');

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
        INLINE_OTHER_NETWORK.test(body) || (INLINE_FETCH.test(body) && !FETCH_ALLOWED.includes(rel));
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

  it('main/bridge.ts alone talks to the court: one request, to the configured address, with checks left on (CONCEPT §15)', async () => {
    const body = await code(join(SRC, BRIDGE));

    // 1. Exactly one call site, and no network module in any import form. The transport is
    //    Chromium's, loaded by a dynamic import of Electron, so the system's certificates apply.
    expect(importsAny(NETWORK_MODULES).test(body)).toBe(false);
    expect(body.match(/\bfetch\s*\(/g) ?? []).toHaveLength(1);
    expect(body).toMatch(/await net\.fetch\(url, \{ \.\.\.init, redirect: 'error' \}\);/);
    expect(body).toMatch(/await import\('electron'\)/);
    expect(importsAny(ELECTRON, { subpaths: true }).test(body.replace(/await import\('electron'\)/g, ''))).toBe(false);

    // 2. Every request goes through one call, to the configured origin plus one of the contract's
    //    three paths; the key goes in one header.
    expect(body.match(/this\.transport\(/g) ?? []).toHaveLength(1);
    expect(body).toMatch(/this\.transport\(url, \{/);
    for (const [url, method] of [['reportUrl', 'POST'], ['ideasUrl', 'GET'], ['confirmUrl', 'POST']]) {
      expect(body, url).toMatch(new RegExp(`this\\.call\\(connection, ${url}\\(connection\\.origin\\), '${method}'`));
    }
    // The fourth call confirms an answer of the court that was written into a card (CONCEPT §11).
    expect(body).toMatch(/this\.call\(connection, answersConfirmUrl\(connection\.origin\), 'POST'/);
    expect(body.match(/this\.call\(/g) ?? []).toHaveLength(4);
    expect(body.match(/Authorization/g) ?? []).toHaveLength(1);

    // 3. Nothing is sent unless the store says the bridge is on, and a request can neither hang
    //    nor follow a redirect.
    expect(body).toMatch(/const connection = this\.store\.connection\(\);\s*if \(connection === null\) \{/);
    expect(body.indexOf('this.store.connection()')).toBeLessThan(body.indexOf('this.transport('));
    expect(body).toMatch(/new AbortController\(\)/);

    // 4. The report is built by the pure function and checked against the contract before it leaves.
    expect(body).toMatch(/buildReport\(/);
    expect(body.indexOf('checkBridgeReport(report)')).toBeGreaterThan(-1);
    expect(body.indexOf('checkBridgeReport(report)')).toBeLessThan(body.indexOf('this.send('));

    // 5. The key is in no log: this module and the store print nothing.
    for (const file of [BRIDGE, join('main', 'bridgeStore.ts')]) {
      expect(await code(join(SRC, file)), file).not.toMatch(/console\.|process\.std(out|err)/);
    }

    // 6. Certificate checks are never switched off, anywhere in the app.
    for (const file of await sourceFiles(SRC)) {
      expect(await code(file), relative(SRC, file)).not.toMatch(
        /rejectUnauthorized|NODE_TLS_REJECT_UNAUTHORIZED|ignore-certificate-errors|setCertificateVerifyProc|certificate-error|allow-insecure-localhost/,
      );
    }

    // 7. Nobody else makes the report's URL, and the renderer's view of the bridge has no key.
    const users: string[] = [];
    for (const file of await sourceFiles(SRC)) {
      if (/\breportUrl\(/.test(await code(file))) users.push(relative(SRC, file));
    }
    expect(users.sort()).toEqual([BRIDGE, join('core', 'bridge', 'address.ts')].sort());
    for (const name of ['ideasUrl', 'confirmUrl']) {
      const callers: string[] = [];
      for (const file of await sourceFiles(SRC)) {
        if (new RegExp(`\\b${name}\\(`).test(await code(file))) callers.push(relative(SRC, file));
      }
      expect(callers.sort(), name).toEqual([BRIDGE, join('core', 'bridge', 'address.ts')].sort());
    }
    const ipc = await readFile(join(SRC, 'shared', 'ipc.ts'), 'utf8');
    const view = /export interface BridgeView \{[\s\S]*?\n\}/.exec(ipc)?.[0] ?? '';
    expect(view).toMatch(/hasKey: boolean/);
    expect(view).not.toMatch(/\bkey: string|sealedKey/);
  });

  it('four files outside core/ write to disk, and only main/cards.ts and main/intake.ts write into a project', async () => {
    const writers: string[] = [];
    for (const file of await sourceFiles(SRC)) {
      const rel = relative(SRC, file);
      if (rel.startsWith(`core${sep}`)) continue;
      if (FS_WRITE.test(await code(file))) writers.push(rel);
    }
    // The app's own data dir (settings, the main window's bounds, the snoozed cards; the
    // updater's version note), all through `atomicJson.ts`, the card answer and the intake file. A fifth writer has to be argued for here.
    expect(writers.sort()).toEqual([join('main', 'atomicJson.ts'), CARDS, INTAKE, UPDATER].sort());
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

    // 3b. The court's answer (CONCEPT §11) adds no write path: it finds the card by listing the asks
    //     folder, takes only an `A<number>` id from the court, leaves an answered, closed or done card
    //     alone, and writes through `answerCard` like the King's own answer.
    expect(body).toMatch(/COURT_CARD_ID = \/\^A\\d\+\$\//);
    const court = body.slice(body.indexOf('export async function answerFromCourt('));
    expect(court).toMatch(/await projectFolder\(projectPath, asksFolder\)/);
    expect(court).toMatch(/card\.status !== 'open'/);
    expect(court.match(/await answerCard\(/g) ?? []).toHaveLength(1);

    // 4. Plain Node: no Electron, no shell, no network, no Claude Code location.
    expect(importsAny(`${ELECTRON}|node:child_process|child_process`, { subpaths: true }).test(body)).toBe(false);
    expect(importsAny(NETWORK_MODULES).test(body)).toBe(false);
    expect(INLINE_FETCH.test(body)).toBe(false);
    expect(body).not.toMatch(/claudeDir|claudeHome|claudeRoot|\.claude\b/i);
  });

  it('main/intake.ts creates new intake files and changes only the column line of one it wrote (CONCEPT §15)', async () => {
    const body = await code(join(SRC, INTAKE));

    // 1. Exactly three writes. The new intake file cannot replace one: exclusive create. The
    //    court's ORDER.md in the ideas folder: the whole file, a fixed name. And the column rewrite,
    //    whose text is the parser's `withIntakeColumn` of the file just read: only that line moves.
    //    No other fs verb: nothing is made a folder, moved, appended to or deleted.
    expect(body.match(/\bwriteFile\s*\(/g) ?? []).toHaveLength(3);
    expect(body).toMatch(/await writeFile\(file, text, \{ encoding: 'utf8', flag: 'wx' \}\)/);
    expect(body.match(/await writeFile\(file, next, 'utf8'\)/g) ?? []).toHaveLength(2);
    expect(body).toMatch(/const next = orderText\(entries\.map/);
    expect(body).toMatch(/const next = withIntakeColumn\(old, column\);/);
    expect(body).toMatch(/const ORDER_FILE = 'ORDER\.md'/);
    expect(body.replace(/\bwriteFile\s*\(/g, '')).not.toMatch(FS_WRITE);

    // 1b. The column rewrite touches only a file the app wrote: a plain file (no link), this id's,
    //     with the court's `Kingdom,` source, all checked before its one write.
    const start = body.indexOf('export async function setIntakeColumn(');
    expect(start).toBeGreaterThan(-1);
    const column = body.slice(start, body.indexOf('\nexport ', start + 1));
    const write = column.indexOf('await writeFile(');
    expect(write).toBeGreaterThan(-1);
    for (const guard of ['await intakeFolder(target)', 'await lstat(file)', 'parseIntake(', 'found.id !== id', "startsWith('Kingdom,')", 'withIntakeColumn(']) {
      expect(column.indexOf(guard), guard).toBeGreaterThan(-1);
      expect(column.indexOf(guard), guard).toBeLessThan(write);
    }

    // 2. The name is the parser's and plain, the folder is resolved inside the project (symlinks
    //    followed) and must already hold the README, and the file lies directly in that folder.
    expect(body).toMatch(/const \{ name, text \} = intakeFile\(idea\);/);
    expect(body).toMatch(/PLAIN_NAME = \/\^\[a-z0-9\]\[a-z0-9-\]\*\\\.md\$\//);
    //    The check lives in projectFolder.ts, which both intake.ts and the court's answer use.
    expect(body).toMatch(/await projectFolder\(target\.projectPath, target\.folder\)/);
    const folderCheck = await code(join(SRC, 'main', 'projectFolder.ts'));
    expect(folderCheck).toMatch(/insideProject\(projectPath, folder\)/);
    expect(folderCheck).toMatch(/await realpath\(projectPath\)/);
    expect(body.indexOf("'readme.md'")).toBeGreaterThan(-1);
    expect(body.indexOf("'readme.md'")).toBeLessThan(body.indexOf('await writeFile('));
    expect(body).toMatch(/relative\(folder, file\) !== name/);

    // 3. Plain Node: no git, no program, no Electron, no network, no Claude Code location.
    expect(importsAny(`${ELECTRON}|node:child_process|child_process`, { subpaths: true }).test(body)).toBe(false);
    expect(importsAny(NETWORK_MODULES).test(body)).toBe(false);
    expect(INLINE_FETCH.test(body)).toBe(false);
    expect(body).not.toMatch(/\bgit\b|claudeDir|claudeHome|\.claude\b/i);

    // 4. Only the bridge's idea path can reach it: the wiring in index.ts hands it over, and the
    //    bridge calls it for an idea of a ticked project, after resolving that project by its key.
    const users: string[] = [];
    for (const file of await sourceFiles(SRC)) {
      if (/\bwriteIntakeIdea\b/.test(await code(file))) users.push(relative(SRC, file));
    }
    expect(users.sort()).toEqual([join('main', 'index.ts'), INTAKE].sort());
    const columnUsers: string[] = [];
    for (const file of await sourceFiles(SRC)) {
      if (/\bsetIntakeColumn\b/.test(await code(file))) columnUsers.push(relative(SRC, file));
    }
    expect(columnUsers.sort()).toEqual([join('main', 'index.ts'), INTAKE].sort());
    const bridge = await code(join(SRC, BRIDGE));
    expect(bridge.match(/intake\.write\(/g) ?? []).toHaveLength(1);
    expect(bridge.indexOf('ticked.find(')).toBeGreaterThan(-1);
    expect(bridge.indexOf('ticked.find(')).toBeLessThan(bridge.indexOf('intake.write('));
    expect(bridge.indexOf('intake.write(')).toBeLessThan(bridge.indexOf('this.confirm('));
    expect(importsAny('node:fs|node:fs/promises|fs|fs/promises').test(bridge)).toBe(false);
  });

  it('main/cleanup.ts alone removes project files: history only, inside the project, into the bin (CONCEPT §14)', async () => {
    // 1. Nothing else can put a file into the bin.
    const users: string[] = [];
    for (const file of await sourceFiles(SRC)) {
      if (/\btrashItem\b/.test(await code(file))) users.push(relative(SRC, file));
    }
    expect(users).toEqual([CLEANUP]);

    const body = await code(join(SRC, CLEANUP));
    // 2. One call site, and no fs verb at all: the app itself unlinks, writes and moves nothing.
    expect(body.match(/\btrashItem\s*\(/g) ?? []).toHaveLength(1);
    expect(body).toMatch(/\(file\) => shell\.trashItem\(file\)/);
    expect(body).not.toMatch(FS_WRITE);
    expect(importsAny('node:fs|node:fs/promises|fs|fs/promises|node:child_process|child_process').test(body)).toBe(false);

    // 3. A blocker ends the call before anything is chosen, and what is chosen comes from the
    //    read made for this call: the parser's list of history, never a list from the renderer.
    expect(body).toMatch(/const blocked = blockerOf\(read, context\);\s*if \(blocked !== null\) return/);
    expect(body).toMatch(/const chosen = selectCleanup\(read\.history, request, context\.now\);/);
    expect(body.indexOf('blockerOf(read, context);')).toBeLessThan(body.indexOf('selectCleanup(read.history'));

    // 4. Every path is resolved inside the project root, and an item with one refused path goes
    //    not at all.
    expect(body).toMatch(/item\.paths\.map\(\(path\) => insideProject\(context\.projectPath, path\)\)/);
    expect(body).toMatch(/if \(files\.some\(\(file\) => file === null\)\) \{\s*failed\.push\(item\.id\);\s*continue;/);
    // There is no bin on a network or WSL path, so nothing is removed there.
    expect(body).toMatch(/binBlocker\(context\.projectPath\) \?\?/);

    // 5. No network, no Claude Code location.
    expect(importsAny(NETWORK_MODULES).test(body)).toBe(false);
    expect(INLINE_FETCH.test(body)).toBe(false);
    expect(body).not.toMatch(/claudeDir|claudeHome|claudeRoot|\.claude\b/i);

    // 6. The handler checks the request and reads the project again right before it removes.
    const ipc = await code(join(SRC, 'main', 'ipc.ts'));
    expect(ipc.match(/removeHistory\(/g) ?? []).toHaveLength(1);
    expect(ipc).toMatch(/const request = toCleanupRequest\(raw\);/);
    expect(ipc).toMatch(
      /const read = await deps\.repository\.cleanupRead\(project\.path\);[^;]*;\s*const result = await removeHistory\(read, request, \{ projectPath: project\.path,/,
    );
  });

  it('the prototype viewer reads only prototype pages, for a sandboxed frame that stays offline (CONCEPT §13)', async () => {
    // 1. The scheme is declared and answered in one file, without any privilege that would let a
    //    page past the app's rules, and from the server that resolves inside the folder.
    const owners: string[] = [];
    for (const file of await sourceFiles(SRC)) {
      if (/registerSchemesAsPrivileged|protocol\.handle\(/.test(await code(file))) owners.push(relative(SRC, file));
    }
    expect(owners).toEqual([join('main', 'prototypes.ts')]);
    const main = await code(join(SRC, 'main', 'prototypes.ts'));
    expect(main).toMatch(/privileges: \{ standard: true, secure: true, supportFetchAPI: true \}/);
    expect(main).not.toMatch(/bypassCSP|corsEnabled|allowServiceWorkers/);
    expect(main).toMatch(/protocol\.handle\(PROTOTYPE_SCHEME,/);
    expect(main).toMatch(/server\.serve\(request\.method, request\.url\)/);

    // 2. The server: a file is served only when it resolves inside the token's folder, with the
    //    policy on every answer; it has no network of its own (the N1 and write rules cover it too).
    const server = await code(join(SRC, 'core', 'prototypes', 'server.ts'));
    expect(server).toMatch(/return back === '' \|\| back\.startsWith\('\.\.'\) \|\| isAbsolute\(back\) \? null : full;/);
    expect(server).toMatch(/'Content-Security-Policy': PROTOTYPE_CSP/);
    expect(server).toMatch(/if \(method !== 'GET' && method !== 'HEAD'\) return refused\(405\);/);
    expect(server).not.toMatch(/https?:\/\//);

    // 3. The frame: sandboxed, without the right to navigate the window or open one, and kept on
    //    the scheme; the window's own policy allows no other frame source.
    const windows = await code(join(SRC, 'main', 'windows.ts'));
    expect(windows).toMatch(/confinePrototypeFrames\(window\.webContents\)/);
    expect(main).toMatch(/if \(!event\.isMainFrame && !event\.url\.startsWith\(`\$\{PROTOTYPE_SCHEME\}:\/\/`\)\) event\.preventDefault\(\);/);
    const frames: string[] = [];
    for (const file of await sourceFiles(join(SRC, 'renderer'))) {
      const body = await code(file);
      for (const frame of body.match(/<iframe[\s\S]*?\/>/g) ?? []) frames.push(frame);
      expect(body, relative(SRC, file)).not.toMatch(/<webview|dangerouslySetInnerHTML/);
    }
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatch(/sandbox="allow-scripts allow-same-origin allow-forms"/);
    const page = await readFile(join(SRC, 'renderer', 'index.html'), 'utf8');
    expect(page).toMatch(/default-src 'none';[^"]*frame-src scrum-proto:"/);
    expect(page.match(/scrum-proto:/g) ?? []).toHaveLength(1);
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
    for (const channel of [
      'getProjectDetail',
      'focusProject',
      'openInVsCode',
      'openProjectFolder',
      'getStory',
      'getDoneStories',
      'openStoryFile',
      'openPrototype',
      'getCleanupPlan',
      'cleanUpProject',
    ]) {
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
    // Besides VS Code, only the session focusing in `main/focus/`, the WSL probes of `core/` and
    // the macOS self-update (its own rule below) run programs; none of them is a way to start
    // VS Code.
    expect(spawners).toContain(VSCODE);
    expect(spawners.filter((rel) => rel.startsWith(`main${sep}`) && !rel.startsWith(`main${sep}focus${sep}`)).sort()).toEqual(
      [MAC_INSTALL, VSCODE].sort(),
    );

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

  it('macOS: only main/macInstall.ts replaces the app, with ditto and one fixed script, and writes no file itself', async () => {
    const body = await code(join(SRC, MAC_INSTALL));
    // Two programs, by absolute path: the unpacker and the shell that runs the swap.
    expect(body).toMatch(/const DITTO = '\/usr\/bin\/ditto';/);
    expect(body).toMatch(/const SH = '\/bin\/sh';/);
    expect(body.match(/\bexecFile\(/g) ?? []).toHaveLength(1);
    expect(body).toMatch(/execFile\(DITTO, \['-x', '-k', zip, stage\]/);
    expect(body.match(/\bspawn\(/g) ?? []).toHaveLength(1);
    // The script is the constant; every path is an argument after it, never part of its text.
    expect(body).toMatch(/spawn\(SH, \['-c', SWAP_SCRIPT, 'scrum-control-update', \.\.\.swapArgs\(plan\)\], \{ detached: true, stdio: 'ignore' \}\)/);
    expect(body).not.toMatch(/(?<![.\w])(exec|execSync|execFileSync|spawnSync|fork)\s*\(/);
    expect(body).not.toMatch(/shell:\s*true/);
    // The plan is checked before the shell sees it.
    expect(body.indexOf('swapPlanProblem(plan)')).toBeGreaterThan(-1);
    expect(body.indexOf('swapPlanProblem(plan)')).toBeLessThan(body.indexOf('spawn(SH'));
    // What came out of the zip is checked before it is called an update.
    expect(body).toMatch(/stagedBundleProblem\(plist, version\)/);
    // It moves nothing itself: the swap is the script's, after the app has quit.
    expect(body).not.toMatch(FS_WRITE);
    // No quarantine flag is removed and nothing is run with more rights.
    expect(body).not.toMatch(/xattr|sudo|osascript/);

    // The script: fixed text without a single interpolated path, and the update stays where it was unpacked.
    const core = await readFile(join(SRC, 'core', 'updates', 'macInstall.ts'), 'utf8');
    const script = /export const SWAP_SCRIPT = `([\s\S]*?)`;/.exec(core)?.[1] ?? '';
    expect(script).toContain('mv "$bundle" "$old" || fail');
    expect(script.match(/\$\{[^}]+\}/g) ?? []).toEqual(['${STAGE_PREFIX}']);
    expect(script).not.toMatch(/xattr|sudo|osascript|curl|eval/);

    // Only the updater installs: nobody else in main can unpack or swap.
    const users: string[] = [];
    for (const file of await sourceFiles(join(SRC, 'main'))) {
      const rel = relative(SRC, file);
      if (rel === MAC_INSTALL) continue;
      if (/\b(stageUpdate|startSwap)\b/.test(await code(file))) users.push(rel);
    }
    expect(users).toEqual([UPDATER]);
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
    expect(body.match(/\.autoDownload = false/g) ?? []).toHaveLength(2);
    // Only a packaged Windows or macOS build gets an updater: a dev run can request nothing.
    expect(body).toMatch(/if \(!app\.isPackaged \|\| \(process\.platform !== 'win32' && process\.platform !== 'darwin'\)\) return null;/);
    // macOS: the library's install (Squirrel.Mac, through a loopback server it would start) is
    // never armed and never reached - N1 allows no listening socket.
    expect(body).toMatch(/updater\.autoInstallOnAppQuit = false;/);
    expect(body).toMatch(/replaceSquirrelStep\(updater\);/);
    expect(body).not.toMatch(/nativeUpdater|setFeedURL|createServer/);
    // The download is compared with the release's own list before it is unpacked.
    expect(body.indexOf('expected.digests.includes(digest)')).toBeGreaterThan(-1);
    expect(body.indexOf('expected.digests.includes(digest)')).toBeLessThan(body.indexOf('await deps.stage('));
    expect(body).toMatch(/stage: stageUpdate,/);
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
