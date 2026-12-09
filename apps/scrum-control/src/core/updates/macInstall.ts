/**
 * What the macOS self-update decides before anything is moved (CONCEPT §9). Pure: paths in,
 * answers out - it reads one file (the digest of the download) and starts and writes nothing.
 *
 * Why the app installs its own update on macOS: the system's updater (Squirrel.Mac, behind
 * Electron's `autoUpdater`) only accepts an update that carries the same Developer ID signature
 * as the running app. Scrum Control is signed ad hoc - no Apple account, no notarization - and
 * an ad-hoc signature is bound to one build, so the next version never satisfies it. The library
 * still finds, downloads and checks the update; replacing the app is done here and in
 * `main/macInstall.ts`: unpack the verified zip, look at what came out, and after the app has
 * quit swap the bundle, with the old one put back if the swap fails.
 */

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { posix } from 'node:path';

/** The bundle identifier the update must carry: `appId` in `electron-builder.yml`. */
export const MAC_BUNDLE_ID = 'solutions.aidu.scrum-control';

/** The folder name a staged update is unpacked into, inside the updater's cache. */
export const STAGE_PREFIX = 'staged-';

/**
 * The running application bundle, from the executable inside it:
 * `/Applications/Scrum Control.app/Contents/MacOS/Scrum Control` → `/Applications/Scrum Control.app`.
 * Null when the executable is not in a bundle (a dev run).
 */
export function macBundlePath(execPath: string): string | null {
  const match = /^(\/.+\.app)\/Contents\/MacOS\/[^/]+$/.exec(execPath);
  return match ? match[1]! : null;
}

/**
 * Why the app cannot be replaced where it is, in words for the owner; null when it can.
 * `isWritable` answers for the folder that holds the bundle.
 */
export function macInstallBlocker(bundle: string | null, isWritable: (folder: string) => boolean): string | null {
  if (bundle === null) return 'Scrum Control is not running from an application bundle, so it cannot update itself.';
  // Started from the Downloads folder without moving it: macOS runs a read-only shadow copy.
  if (bundle.includes('/AppTranslocation/')) {
    return 'macOS runs Scrum Control from a temporary copy. Move Scrum Control to the Applications folder and start it from there to get updates.';
  }
  if (bundle.startsWith('/Volumes/')) {
    return 'Scrum Control runs from a disk image. Move it to the Applications folder and start it from there to get updates.';
  }
  const folder = posix.dirname(bundle);
  if (!isWritable(folder)) {
    return `Scrum Control may not change ${folder}, so it cannot replace itself there. Move it to a folder of your own - the Applications folder in your home folder, for one - to get updates.`;
  }
  return null;
}

/** A `<key>…</key><string>…</string>` pair of an XML property list, null when it is not there. */
export function plistString(plist: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`<key>${escaped}</key>\\s*<string>([^<]*)</string>`).exec(plist);
  return match ? match[1]!.trim() : null;
}

/**
 * Why an unpacked bundle is not the update that was asked for, null when it is: it has to be
 * this app (the bundle identifier) in the version the release named. `plist` is the text of its
 * `Contents/Info.plist`, null when that file could not be read.
 */
export function stagedBundleProblem(plist: string | null, expectedVersion: string): string | null {
  if (plist === null) return 'the update holds no application';
  const id = plistString(plist, 'CFBundleIdentifier');
  if (id !== MAC_BUNDLE_ID) return `the update is not Scrum Control (${id ?? 'no identifier'})`;
  const version = plistString(plist, 'CFBundleShortVersionString');
  if (version !== expectedVersion.replace(/^v/i, '')) {
    return `the update is version ${version ?? 'unknown'}, not ${expectedVersion}`;
  }
  return null;
}

/** The SHA-512 of a file, base64 as `latest-mac.yml` writes it. */
export function fileSha512(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha512');
    const stream = createReadStream(path);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('base64')));
  });
}

/** The digests of the zip files a release lists: the download has to be one of them. */
export function zipDigests(files: ReadonlyArray<{ url?: unknown; sha512?: unknown }> | null | undefined): string[] {
  const out: string[] = [];
  for (const file of files ?? []) {
    if (typeof file.url !== 'string' || typeof file.sha512 !== 'string') continue;
    if (/\.zip(?:[?#].*)?$/i.test(file.url) && file.sha512 !== '') out.push(file.sha512);
  }
  return out;
}

/** What the swap is told. Every value is a path or a word of the app's own making. */
export interface SwapPlan {
  /** The running app's process: the swap waits for it to end. */
  pid: number;
  /** The bundle to replace. */
  bundle: string;
  /** The unpacked new bundle. */
  staged: string;
  /** The folder the update was unpacked into; removed at the end, whatever happened. */
  stage: string;
  /** Start the app again afterwards ("Install and restart"), or leave it closed (install on quit). */
  relaunch: boolean;
  /** A file written when the swap failed, so the next start can say so. */
  marker: string;
  version: string;
}

/**
 * Why a plan must not be run, null when it may: the swap moves and removes folders, so each
 * path has to be the kind of thing it claims to be before a shell ever sees it.
 */
export function swapPlanProblem(plan: SwapPlan): string | null {
  const absolute = [plan.bundle, plan.staged, plan.stage, plan.marker].every((path) => path.startsWith('/') && !path.includes('\n'));
  if (!absolute) return 'a path of the update is not absolute';
  if (!Number.isInteger(plan.pid) || plan.pid <= 1) return 'the app has no process id';
  if (!plan.bundle.endsWith('.app') || plan.bundle.split('/').filter(Boolean).length < 2) return 'the app to replace is not an application bundle';
  if (!posix.basename(plan.stage).startsWith(STAGE_PREFIX)) return 'the update was not unpacked where it should be';
  if (posix.dirname(plan.staged) !== plan.stage || !plan.staged.endsWith('.app')) return 'the unpacked update lies outside its folder';
  if (plan.bundle === plan.staged || plan.bundle.startsWith(`${plan.stage}/`)) return 'the update would replace itself';
  return null;
}

/**
 * The swap, run by `/bin/sh` after the app has quit. It waits for the app's process to end (a
 * minute at most), moves the old bundle aside, moves the new one in, and puts the old one back
 * when that fails. It ignores the signals of a logout, so the two moves are not torn apart. The unpacking folder is removed at the end - except in the one case where it
 * still holds the old app, which is then left there rather than lost. On a failure the marker
 * file is written. Every path is an argument, never part of this text.
 *
 *   $1 pid  $2 bundle  $3 staged bundle  $4 stage folder  $5 relaunch (1|0)  $6 marker  $7 version
 */
export const SWAP_SCRIPT = `
pid="$1"; bundle="$2"; staged="$3"; stage="$4"; relaunch="$5"; marker="$6"; version="$7"
trap '' HUP INT TERM
case "$stage" in */${STAGE_PREFIX}*) ;; *) exit 2 ;; esac
case "$bundle" in /*.app) ;; *) exit 2 ;; esac
note() {
  mkdir -p "$(dirname "$marker")" 2>/dev/null
  printf '%s\\n' "$version" > "$marker" 2>/dev/null
}
fail() {
  note
  rm -rf "$stage"
  if [ "$relaunch" = "1" ] && [ -d "$bundle" ]; then /usr/bin/open -n "$bundle"; fi
  exit 1
}
n=0
while kill -0 "$pid" 2>/dev/null; do
  n=$((n + 1))
  if [ "$n" -gt 300 ]; then fail; fi
  sleep 0.2
done
[ -d "$staged" ] || fail
old="$stage/previous.app"
mv "$bundle" "$old" || fail
if ! mv "$staged" "$bundle"; then
  if ! mv "$old" "$bundle"; then
    note
    exit 3
  fi
  fail
fi
rm -rf "$stage"
if [ "$relaunch" = "1" ]; then /usr/bin/open -n "$bundle"; fi
exit 0
`;

/** The arguments of the swap, in the order the script reads them. */
export function swapArgs(plan: SwapPlan): string[] {
  return [String(plan.pid), plan.bundle, plan.staged, plan.stage, plan.relaunch ? '1' : '0', plan.marker, plan.version];
}
