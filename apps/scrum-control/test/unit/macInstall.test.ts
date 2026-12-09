/**
 * The macOS self-update's decisions (CONCEPT §9): where the app is, why it cannot be replaced
 * there, whether an unpacked bundle is the update that was asked for, and the swap itself - the
 * script is run for real against throwaway folders wherever there is a `/bin/sh`.
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MAC_BUNDLE_ID,
  SWAP_SCRIPT,
  fileSha512,
  macBundlePath,
  macInstallBlocker,
  plistString,
  stagedBundleProblem,
  swapArgs,
  swapPlanProblem,
  zipDigests,
  type SwapPlan,
} from '../../src/core/updates/macInstall.ts';

const BUNDLE = '/Applications/Scrum Control.app';

function plist(id: string, version: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleDisplayName</key>
  <string>Scrum Control</string>
  <key>CFBundleIdentifier</key>
  <string>${id}</string>
  <key>CFBundleShortVersionString</key>
  <string>${version}</string>
  <key>CFBundleVersion</key>
  <string>${version}.412</string>
</dict></plist>`;
}

const plan: SwapPlan = {
  pid: 4242,
  bundle: BUNDLE,
  staged: '/Users/me/Library/Caches/scrum-control-updater/pending/staged-1.2.3/Scrum Control.app',
  stage: '/Users/me/Library/Caches/scrum-control-updater/pending/staged-1.2.3',
  relaunch: true,
  marker: '/Users/me/Library/Application Support/scrum-control/updates/mac-install-failed',
  version: '1.2.3',
};

describe('where the app is and whether it can be replaced there', () => {
  it('names the bundle of the running executable', () => {
    expect(macBundlePath(`${BUNDLE}/Contents/MacOS/Scrum Control`)).toBe(BUNDLE);
    expect(macBundlePath('/Users/me/Apps/Tools.app/Scrum Control.app/Contents/MacOS/Scrum Control')).toBe('/Users/me/Apps/Tools.app/Scrum Control.app');
    // A dev run: Electron's own binary inside node_modules is a bundle too, but never packaged
    // - `createUpdater` stops before this; a plain binary has none.
    expect(macBundlePath('/usr/local/bin/node')).toBeNull();
    expect(macBundlePath('C:\\Program Files\\Scrum Control\\Scrum Control.exe')).toBeNull();
  });

  it('refuses a translocated app, a disk image and a folder it cannot change, in words', () => {
    const yes = (): boolean => true;
    expect(macInstallBlocker(BUNDLE, yes)).toBeNull();
    expect(macInstallBlocker(null, yes)).toMatch(/not running from an application bundle/);
    expect(macInstallBlocker('/private/var/folders/x/T/AppTranslocation/1B2C/d/Scrum Control.app', yes)).toMatch(/Move Scrum Control to the Applications folder/);
    expect(macInstallBlocker('/Volumes/Scrum Control 1.2.3/Scrum Control.app', yes)).toMatch(/disk image/);
    const asked: string[] = [];
    const blocked = macInstallBlocker(BUNDLE, (folder) => {
      asked.push(folder);
      return false;
    });
    expect(asked).toEqual(['/Applications']);
    expect(blocked).toMatch(/may not change \/Applications, so it cannot replace itself there/);
  });
});

describe('what came out of the zip', () => {
  it('reads a string of a property list', () => {
    const text = plist(MAC_BUNDLE_ID, '1.2.3');
    expect(plistString(text, 'CFBundleIdentifier')).toBe(MAC_BUNDLE_ID);
    expect(plistString(text, 'CFBundleShortVersionString')).toBe('1.2.3');
    // The key is taken literally, and a key that is only a prefix of another is not that one.
    expect(plistString(text, 'CFBundleVersion')).toBe('1.2.3.412');
    expect(plistString(text, 'CFBundle.*')).toBeNull();
    expect(plistString(text, 'LSMinimumSystemVersion')).toBeNull();
  });

  it('accepts only this app in the version the release named', () => {
    expect(stagedBundleProblem(plist(MAC_BUNDLE_ID, '1.2.3'), '1.2.3')).toBeNull();
    expect(stagedBundleProblem(plist(MAC_BUNDLE_ID, '1.2.3'), 'v1.2.3')).toBeNull();
    expect(stagedBundleProblem(null, '1.2.3')).toBe('the update holds no application');
    expect(stagedBundleProblem(plist('com.example.other', '1.2.3'), '1.2.3')).toBe('the update is not Scrum Control (com.example.other)');
    expect(stagedBundleProblem(plist(MAC_BUNDLE_ID, '1.2.2'), '1.2.3')).toBe('the update is version 1.2.2, not 1.2.3');
    expect(stagedBundleProblem('<plist/>', '1.2.3')).toBe('the update is not Scrum Control (no identifier)');
  });

  it('hashes a file the way latest-mac.yml writes it, and lists the zips of a release', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mac-install-'));
    const file = join(dir, 'update.zip');
    writeFileSync(file, 'not a zip, but bytes');
    expect(await fileSha512(file)).toBe(createHash('sha512').update('not a zip, but bytes').digest('base64'));
    await expect(fileSha512(join(dir, 'missing.zip'))).rejects.toThrow();
    rmSync(dir, { recursive: true, force: true });

    expect(
      zipDigests([
        { url: 'ScrumControl-1.2.3-arm64-mac.zip', sha512: 'AAA' },
        { url: 'ScrumControl-1.2.3-x64-mac.zip', sha512: 'BBB' },
        { url: 'ScrumControl-1.2.3-arm64-mac.dmg', sha512: 'CCC' },
        { url: 'ScrumControl-1.2.3-x64-mac.zip.blockmap', sha512: 'DDD' },
        { url: 'broken.zip', sha512: '' },
        { url: 7, sha512: 'EEE' },
      ]),
    ).toEqual(['AAA', 'BBB']);
    expect(zipDigests(undefined)).toEqual([]);
  });
});

describe('the swap plan', () => {
  it('passes the paths as arguments, in the order the script reads them', () => {
    expect(swapPlanProblem(plan)).toBeNull();
    expect(swapArgs(plan)).toEqual(['4242', plan.bundle, plan.staged, plan.stage, '1', plan.marker, '1.2.3']);
    expect(swapArgs({ ...plan, relaunch: false })[4]).toBe('0');
  });

  it('refuses a plan whose paths are not what they claim to be', () => {
    expect(swapPlanProblem({ ...plan, bundle: 'Scrum Control.app' })).toMatch(/not absolute/);
    expect(swapPlanProblem({ ...plan, marker: '/tmp/a\nb' })).toMatch(/not absolute/);
    expect(swapPlanProblem({ ...plan, pid: 1 })).toMatch(/no process id/);
    expect(swapPlanProblem({ ...plan, bundle: '/Applications' })).toMatch(/not an application bundle/);
    expect(swapPlanProblem({ ...plan, bundle: '/x.app' })).toMatch(/not an application bundle/);
    // A stage that is not the app's own unpacking folder would be removed all the same.
    expect(swapPlanProblem({ ...plan, stage: '/Users/me/Documents', staged: '/Users/me/Documents/Scrum Control.app' })).toMatch(/not unpacked where it should be/);
    expect(swapPlanProblem({ ...plan, staged: '/Users/me/Elsewhere/Scrum Control.app' })).toMatch(/outside its folder/);
    expect(swapPlanProblem({ ...plan, bundle: `${plan.stage}/Scrum Control.app` })).toMatch(/replace itself/);
  });

  it('is fixed text: no path is ever part of the script', () => {
    expect(SWAP_SCRIPT).toContain('case "$stage" in */staged-*) ;; *) exit 2 ;; esac');
    expect(SWAP_SCRIPT).not.toMatch(/Applications|Users|Scrum Control/);
    expect(SWAP_SCRIPT).not.toMatch(/xattr|sudo|osascript|curl|eval/);
  });
});

// The script itself, where a POSIX shell exists (the macOS job; not the Windows one).
describe.skipIf(process.platform === 'win32' || !existsSync('/bin/sh'))('the swap script, run against throwaway folders', () => {
  function world(): { base: string; plan: SwapPlan } {
    const base = mkdtempSync(join(tmpdir(), 'mac-swap-'));
    const bundle = join(base, 'Applications', 'Scrum Control.app');
    const stage = join(base, 'cache', 'staged-1.2.3');
    const staged = join(stage, 'Scrum Control.app');
    mkdirSync(join(bundle, 'Contents'), { recursive: true });
    mkdirSync(join(staged, 'Contents'), { recursive: true });
    writeFileSync(join(bundle, 'Contents', 'v'), 'old');
    writeFileSync(join(staged, 'Contents', 'v'), 'new');
    return { base, plan: { pid: 0, bundle, staged, stage, relaunch: false, marker: join(base, 'data', 'updates', 'mac-install-failed'), version: '1.2.3' } };
  }

  /**
   * A process that ends soon stands in for the app; the script waits for it. It is started by a
   * shell that ends at once, so it is nobody's child here: a child of this test would stay in
   * the process table until the test collects it, and the script would wait for it in vain.
   */
  function run(swap: SwapPlan): number {
    const pid = Number(execFileSync('/bin/sh', ['-c', 'sleep 0.3 >/dev/null 2>&1 & echo $!'], { encoding: 'utf8' }).trim());
    try {
      execFileSync('/bin/sh', ['-c', SWAP_SCRIPT, 'swap', ...swapArgs({ ...swap, pid })], { stdio: 'ignore', timeout: 20_000 });
      return 0;
    } catch (error) {
      return (error as { status?: number }).status ?? -1;
    }
  }

  it('puts the new app where the old one was and removes the unpacking folder', () => {
    const { base, plan: swap } = world();
    expect(run(swap)).toBe(0);
    expect(readFileSync(join(swap.bundle, 'Contents', 'v'), 'utf8')).toBe('new');
    expect(existsSync(swap.stage)).toBe(false);
    expect(existsSync(swap.marker)).toBe(false);
    rmSync(base, { recursive: true, force: true });
  });

  it('leaves the old app and a marker when there is nothing to move in', () => {
    const { base, plan: swap } = world();
    rmSync(swap.staged, { recursive: true, force: true });
    expect(run(swap)).toBe(1);
    expect(readFileSync(join(swap.bundle, 'Contents', 'v'), 'utf8')).toBe('old');
    expect(readFileSync(swap.marker, 'utf8').trim()).toBe('1.2.3');
    rmSync(base, { recursive: true, force: true });
  });

  it('touches nothing for a folder that is not its own', () => {
    const { base, plan: swap } = world();
    expect(run({ ...swap, stage: join(base, 'cache') })).toBe(2);
    expect(readFileSync(join(swap.bundle, 'Contents', 'v'), 'utf8')).toBe('old');
    expect(existsSync(swap.staged)).toBe(true);
    rmSync(base, { recursive: true, force: true });
  });
});
