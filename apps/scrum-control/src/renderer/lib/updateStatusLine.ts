/**
 * The wording of the self-update in Settings: the one-line state of the Diagnostics list and the
 * summary of the Updates block. Lives in its own file because this project's `test/unit/` has no
 * component-testing library, so the wording is unit tested here rather than through the JSX.
 */

import type { UpdateStatus } from '../../shared/ipc.ts';
import { formatAge, formatDateTime } from './format.ts';

/** `1.3.0` and `v1.3.0` both read as `v1.3.0`. */
export function withV(version: string): string {
  return /^v/i.test(version) ? version : `v${version}`;
}

/** What the updater is doing right now, in a few words. */
export function formatUpdatePhase(status: UpdateStatus): string {
  switch (status.phase) {
    case 'checking':
      return 'checking…';
    case 'downloading':
      return status.downloadPercent === null
        ? `downloading ${withV(status.latestVersion ?? '?')}`
        : `downloading ${withV(status.latestVersion ?? '?')} (${status.downloadPercent}%)`;
    case 'ready':
      return `${withV(status.readyVersion ?? '?')} ready — installs on quit`;
    default:
      return status.updateAvailable ? `${withV(status.latestVersion ?? '?')} available` : 'up to date';
  }
}

export function formatUpdateStatusLine(status: UpdateStatus): string {
  if (!status.enabled) return 'off — no network requests';
  const parts: string[] = [
    'on',
    withV(status.currentVersion),
    status.checkedAt === null ? 'never checked' : `checked ${formatDateTime(status.checkedAt)}`,
  ];
  if (status.checkedAt !== null || status.phase !== 'idle') parts.push(formatUpdatePhase(status));
  if (status.lastOutcome === 'failed') {
    parts.push(status.lastError ? `last attempt failed: ${status.lastError}` : 'last attempt failed');
  }
  return parts.join(' · ');
}

/** How the Updates block colours its state: a chip tone and the dot beside the text. */
export type UpdateTone = 'ok' | 'info' | 'warn' | 'bad' | 'muted';

/** What the Updates block shows about the updater: the state in words, a bar, the last check. */
export interface UpdateSummary {
  tone: UpdateTone;
  /** The state in a short sentence: "You are up to date", "Downloading v1.1.0". */
  headline: string;
  /** Download progress 0-100 while a download runs; null otherwise (null percent = unknown). */
  percent: number | null;
  /** True while a check or a download is running. */
  busy: boolean;
  /** The version that can be installed now; null until a download is ready. */
  installVersion: string | null;
  /** When the last check ended, as "Last checked 12m ago" / "Not checked yet"; null when off. */
  lastCheck: string | null;
}

/**
 * Turns the updater's status into the words of the Updates block. `status` null is a run without
 * an updater (dev, unpackaged); `enabled` is the setting, which the status mirrors but which
 * the block may know sooner than the next status push.
 */
export function summarizeUpdate(status: UpdateStatus | null, enabled: boolean, now: number): UpdateSummary {
  const none = { percent: null, busy: false, installVersion: null, lastCheck: null };
  if (status === null) {
    return { ...none, tone: 'muted', headline: 'Updates are available in the installed app.' };
  }
  const lastCheck =
    status.checkedAt === null ? 'Not checked yet' : `Last checked ${formatAge(Math.max(0, now - status.checkedAt))}`;
  if (status.phase === 'ready') {
    const version = status.readyVersion ?? status.latestVersion ?? '';
    return {
      tone: 'ok',
      headline: version === '' ? 'An update is ready to install' : `${withV(version)} is ready to install`,
      percent: null,
      busy: false,
      installVersion: version === '' ? '' : withV(version),
      lastCheck,
    };
  }
  if (!enabled) {
    return { ...none, tone: 'muted', headline: 'Automatic updates are off', lastCheck: null };
  }
  if (status.phase === 'checking') {
    return { tone: 'info', headline: 'Checking for updates...', percent: null, busy: true, installVersion: null, lastCheck };
  }
  if (status.phase === 'downloading') {
    const version = status.latestVersion === null ? '' : ` ${withV(status.latestVersion)}`;
    const percent = status.downloadPercent === null ? null : Math.min(100, Math.max(0, Math.round(status.downloadPercent)));
    return {
      tone: 'info',
      headline: percent === null ? `Downloading${version}` : `Downloading${version} - ${percent} %`,
      percent: percent ?? 0,
      busy: true,
      installVersion: null,
      lastCheck,
    };
  }
  if (status.lastOutcome === 'failed') {
    return {
      ...none,
      tone: 'bad',
      headline: status.lastError ? `Last check failed: ${status.lastError}` : 'Last check failed',
      lastCheck,
    };
  }
  if (status.updateAvailable) {
    return {
      ...none,
      tone: 'info',
      headline: `${withV(status.latestVersion ?? '?')} is available`,
      lastCheck,
    };
  }
  return {
    ...none,
    tone: status.checkedAt === null ? 'muted' : 'ok',
    headline: status.checkedAt === null ? 'No check yet' : 'You are up to date',
    lastCheck,
  };
}
