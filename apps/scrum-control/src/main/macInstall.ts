/**
 * The hands of the macOS self-update (CONCEPT §9); what they are told to do is decided in
 * `core/updates/macInstall.ts`, and `updater.ts` is the only caller.
 *
 * Two programs are started here, both by absolute path and without a shell command line:
 *
 *  - `/usr/bin/ditto -x -k <zip> <folder>` unpacks the downloaded and verified update into a
 *    folder of its own inside the updater's cache. `ditto` is what Finder uses: it keeps the
 *    bundle's symlinks, permissions and signature intact, which a plain unzip does not.
 *  - `/bin/sh -c <script> ...` is the swap. It has to outlive the app, which cannot replace its
 *    own bundle while it runs, so it is started detached and waits for the app's process to end.
 *    The script is a constant (`SWAP_SCRIPT`); every path reaches it as an argument, after
 *    `swapPlanProblem` has checked that each one is what it claims to be.
 *
 * Nothing here touches a project: every path comes from the app's own executable, the updater's
 * cache or the app's data folder.
 */

import { execFile, spawn } from 'node:child_process';
import { accessSync, constants, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  STAGE_PREFIX,
  SWAP_SCRIPT,
  macBundlePath,
  macInstallBlocker,
  stagedBundleProblem,
  swapArgs,
  swapPlanProblem,
  type SwapPlan,
} from '../core/updates/macInstall.ts';

const DITTO = '/usr/bin/ditto';
const SH = '/bin/sh';

/** An update that is unpacked, checked and ready to be swapped in. */
export interface StagedUpdate {
  /** The folder it was unpacked into. */
  stage: string;
  /** The new bundle inside it. */
  app: string;
  version: string;
}

function isWritable(folder: string): boolean {
  try {
    accessSync(folder, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** Why the running app cannot be replaced where it is; null when it can. */
export function installBlocker(execPath: string = process.execPath): string | null {
  return macInstallBlocker(macBundlePath(execPath), isWritable);
}

/**
 * Unpacks the update beside the downloaded zip and checks that what came out is this app in the
 * expected version. Rejects with words for the owner otherwise; nothing is replaced here.
 *
 * One folder per version: an update that waits for several starts is unpacked over itself
 * (`ditto` overwrites what is there) instead of once more beside itself, and the library empties
 * the whole folder when the next version is downloaded.
 */
export async function stageUpdate(zip: string, version: string): Promise<StagedUpdate> {
  const stage = join(dirname(zip), `${STAGE_PREFIX}${version.replace(/[^\w.-]/g, '')}`);
  await new Promise<void>((resolve, reject) => {
    execFile(DITTO, ['-x', '-k', zip, stage], { timeout: 120_000 }, (error) => (error ? reject(new Error('The update could not be unpacked.')) : resolve()));
  });
  let app: string | null = null;
  let plist: string | null = null;
  try {
    const name = readdirSync(stage).find((entry) => entry.endsWith('.app'));
    app = name === undefined ? null : join(stage, name);
    plist = app === null ? null : readFileSync(join(app, 'Contents', 'Info.plist'), 'utf8');
  } catch {
    plist = null;
  }
  const problem = stagedBundleProblem(plist, version);
  if (problem !== null || app === null) throw new Error(`The update could not be used: ${problem ?? 'it holds no application'}.`);
  return { stage, app, version };
}

/**
 * Starts the swap for after the app has quit. Throws, with words for the owner, when the plan
 * is not one that may be run; the caller quits the app afterwards.
 */
export function startSwap(staged: StagedUpdate, options: { relaunch: boolean; marker: string }): void {
  const bundle = macBundlePath(process.execPath);
  if (bundle === null) throw new Error('Scrum Control is not running from an application bundle.');
  const plan: SwapPlan = {
    pid: process.pid,
    bundle,
    staged: staged.app,
    stage: staged.stage,
    relaunch: options.relaunch,
    marker: options.marker,
    version: staged.version,
  };
  const problem = swapPlanProblem(plan);
  if (problem !== null) throw new Error(`The update was not installed: ${problem}.`);
  const child = spawn(SH, ['-c', SWAP_SCRIPT, 'scrum-control-update', ...swapArgs(plan)], { detached: true, stdio: 'ignore' });
  child.once('error', () => undefined);
  child.unref();
}
